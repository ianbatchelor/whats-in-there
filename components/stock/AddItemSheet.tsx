"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { LocationType } from "@/lib/household";
import type { StockItem } from "@/lib/domain/stock";
import { todayIso } from "@/lib/domain/dates";
import { fieldsFor, shows } from "@/lib/domain/itemFields";
import { readerError, type ExtractField, type LabelReading } from "@/lib/domain/extraction";
import { addItem } from "@/lib/stock";
import { discardLabelPhoto, readLabelPhoto, shrinkPhoto, uploadLabelPhoto } from "@/lib/labelPhoto";
import { friendlyError } from "@/lib/supabase/errors";
import { Sheet } from "@/components/ui/Sheet";
import { Field } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Spinner } from "@/components/ui/Spinner";
import { IconCamera, IconStack } from "@/components/ui/icons";
import { placeType } from "@/components/home/placeTypes";
import { AmountFields, DetailFields, EMPTY_DRAFT, FrozenOnField, readDraft, type ItemDraft } from "./ItemFields";
import { useAiConsent } from "@/components/stock/AiConsent";
import { EMPTY_WINE, fromDraft, toDraft, WineExtras, WineMain, type WineDraft } from "./WineFields";
import { bottles } from "./ItemRow";
import { BookExtras, BookFinder, BookSuggestions, isbnForSave, ReadingChips } from "./BookFields";
import { checkDetails, type ItemDetails } from "@/lib/domain/itemDetails";
import type { FoundBook } from "@/lib/books";

const CHECK_HINT = "From the photo. Worth a quick check.";

const MAX_SHOTS = 3;

/** Where one label at a time is the usual way in; elsewhere a whole shelf is offered first. */
const FOOD_PLACES: LocationType[] = ["freezer", "fridge", "pantry", "wine"];

/** One uploaded photo of the pack. The first is the front, and the one kept with the item. */
type Shot = { preview: string; path: string };
type Read = { state: "read"; shots: Shot[]; check: ExtractField[]; hasDate: boolean; note?: string };
type Photo =
  | { state: "none" }
  | { state: "reading"; previews: string[]; adding: boolean }
  | Read
  | { state: "failed"; preview: string | null; message: string };

type SheetPlace = { id: string; name: string; type: LocationType };

/** Lets a screen open the camera in the same tap that opens the sheet (phones only allow that inside the tap). */
export type AddItemHandle = { scan: () => void };

export function AddItemSheet({
  open,
  onClose,
  place,
  onAdded,
  places,
  onPickPlace,
  suggestPlace,
  onMany,
  fieldType,
  ref,
}: {
  open: boolean;
  onClose: () => void;
  place: SheetPlace & { householdId: string };
  onAdded: (item: StockItem, movementId: string | null) => void;
  /** When given, the sheet shows these so the place can be chosen or changed after scanning. */
  places?: SheetPlace[];
  onPickPlace?: (place: SheetPlace) => void;
  /** Where a thing with this name usually goes (its place id), so milk lands in the fridge even if the
   * last thing added went in the freezer. Only followed until a place is picked by hand. */
  suggestPlace?: (name: string) => string | null;
  /** When given, offers to add a whole shelf or rail from one photo instead. */
  onMany?: () => void;
  /** The kind of place that decides the details asked for, when it isn't the place's own (a shelf inside a bookshelf). */
  fieldType?: LocationType;
  ref?: Ref<AddItemHandle>;
}) {
  const fields = fieldsFor(fieldType ?? place.type);
  const isFreezer = shows(fields, "frozenOn");
  const isWine = fields.kind === "wine";
  const freshDraft = (): ItemDraft => ({ ...EMPTY_DRAFT, frozenAt: isFreezer ? todayIso() : "" });
  const [wine, setWine] = useState<WineDraft>(EMPTY_WINE);
  const [guessed, setGuessed] = useState(false);
  const [name, setName] = useState("");
  const [chosePlace, setChosePlace] = useState(false);
  const [movedTo, setMovedTo] = useState<string | null>(null);
  const [draft, setDraft] = useState<ItemDraft>(freshDraft);
  const [more, setMore] = useState(false);
  const isBook = fields.kind === "book";
  const [book, setBook] = useState<ItemDetails>({});
  const [picked, setPicked] = useState<{ title: string; author: string | null; coverId: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | undefined>();
  const [photo, setPhoto] = useState<Photo>({ state: "none" });
  const camera = useRef<HTMLInputElement>(null);
  const { withConsent, sheet: consentSheet } = useAiConsent();
  const attempt = useRef(0);
  const keptPaths = useRef<string[]>([]);
  const previews = useRef<string[]>([]);
  const adding = useRef(false);

  // Photos that were uploaded but never saved with an item are removed when the sheet goes away.
  useEffect(() => {
    const urls = previews.current;
    return () => {
      void discardLabelPhoto(...keptPaths.current);
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  // takePhoto only touches refs and the stable withConsent, so the first one stays correct.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useImperativeHandle(ref, () => ({ scan: () => takePhoto(false) }), []);

  const check = new Set(photo.state === "read" ? photo.check : []);

  function forgetPreviews() {
    previews.current.forEach((u) => URL.revokeObjectURL(u));
    previews.current.length = 0;
  }

  function dropPhoto() {
    attempt.current += 1;
    void discardLabelPhoto(...keptPaths.current);
    keptPaths.current = [];
    forgetPreviews();
    setPhoto({ state: "none" });
  }

  function takePhoto(more: boolean) {
    withConsent(() => {
      adding.current = more;
      camera.current?.click();
    });
  }

  // Follows the name to where the same thing was kept before, until someone picks a place themselves.
  useEffect(() => {
    if (!open || chosePlace || !suggestPlace || !places || !onPickPlace || name.trim().length < 3) return;
    const t = setTimeout(() => {
      const id = suggestPlace(name);
      const p = id ? places.find((x) => x.id === id) : undefined;
      if (p && p.id !== place.id) {
        onPickPlace(p);
        setMovedTo(p.name);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [open, name, chosePlace, suggestPlace, places, onPickPlace, place.id]);

  function reset() {
    setName("");
    setChosePlace(false);
    setMovedTo(null);
    setDraft(freshDraft());
    setMore(false);
    setBook({});
    setPicked(null);
    setWine(EMPTY_WINE);
    setGuessed(false);
    setError(null);
    setNameError(undefined);
    attempt.current += 1;
    keptPaths.current = [];
    forgetPreviews();
    setPhoto({ state: "none" });
  }

  function close() {
    dropPhoto();
    onClose();
  }

  function fill(r: LabelReading) {
    setName(r.productName);
    setNameError(undefined);
    // Only what this kind of place asks for is filled in: a book's photo never sets a best-before date.
    const unit = fields.units.includes(r.unit) ? r.unit : fields.units[0]!;
    const on = (k: Parameters<typeof shows>[1]) => shows(fields, k);
    setDraft((d) => ({
      ...d,
      unit,
      amount: unit === r.unit ? String(r.quantity) : "1",
      brand: on("brand") ? r.brand : "",
      size: on("packSize") && r.weightValue ? String(r.weightValue) : "",
      sizeUnit: on("packSize") && r.weightUnit ? r.weightUnit : d.sizeUnit,
      useBy: on("useBy") ? (r.useByDate ?? "") : "",
      bestBefore: on("bestBefore") ? (r.bestBeforeDate ?? "") : "",
    }));
    if (r.wine && isWine) {
      setWine(toDraft(r.wine));
      setGuessed(r.wine.guessed);
      if (r.wine.grape || r.wine.region || r.brand) setMore(true);
      return;
    }
    const filled = (on("brand") && r.brand) || (on("packSize") && r.weightValue) || (on("useBy") && r.useByDate) || (on("bestBefore") && r.bestBeforeDate);
    if (filled || r.check.some((f) => f !== "product_name" && f !== "quantity")) setMore(true);
  }

  /**
   * A new front photo starts again. An extra photo (the back, a side or the lid) is uploaded and read
   * together with the ones already taken, so dates printed on the back are found too. If an extra
   * photo can't be read, the earlier reading stays as it was.
   */
  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const prev = adding.current && photo.state === "read" && photo.shots.length < MAX_SHOTS ? photo : null;
    if (!prev) {
      void discardLabelPhoto(...keptPaths.current);
      keptPaths.current = [];
      forgetPreviews();
    }
    const mine = ++attempt.current;
    setError(null);
    let shown: string | null = null;
    let path: string | null = null;
    const fail = (message: string) => {
      if (path) void discardLabelPhoto(path);
      setPhoto(prev ? { ...prev, note: message } : { state: "failed", preview: shown, message });
    };
    try {
      const small = await shrinkPhoto(file);
      shown = URL.createObjectURL(small);
      previews.current.push(shown);
      if (mine !== attempt.current) return;
      const before = prev?.shots ?? [];
      setPhoto({ state: "reading", previews: [...before.map((s) => s.preview), shown], adding: !!prev });
      path = await uploadLabelPhoto(place.householdId, small, !prev);
      if (mine !== attempt.current) return void discardLabelPhoto(path);
      const shots = [...before, { preview: shown, path }];
      const result = await readLabelPhoto(place.householdId, shots.map((s) => s.path));
      if (mine !== attempt.current) return void discardLabelPhoto(path);
      if (!result.ok) {
        const limited = result.code.startsWith("too_many");
        return fail(prev && !limited ? "We couldn't read that photo, so the details from the first one are kept." : readerError(result.code));
      }
      keptPaths.current = shots.map((s) => s.path);
      fill(result.reading);
      const r = result.reading;
      setPhoto({ state: "read", shots, check: r.check, hasDate: !fields.datesOnPack || (isWine && r.wine ? !!r.wine.vintage : !!(r.useByDate || r.bestBeforeDate)) });
    } catch (err) {
      if (mine !== attempt.current) return;
      fail(err instanceof Error && err.message === "photo_failed" ? "That photo couldn't be opened. Try another one." : friendlyError(err));
    }
  }

  /** A book found by its barcode or picked from the catalogue: fills in what it knows, keeping what was typed. */
  function applyBook(b: FoundBook) {
    if (b.title) setName(b.title);
    setNameError(undefined);
    if (b.author) setDraft((d) => ({ ...d, brand: b.author! }));
    setBook((d) => ({ ...d, isbn: b.isbn ?? d.isbn, coverId: b.coverId ?? undefined }));
    if (b.title) setPicked({ title: b.title, author: b.author, coverId: b.coverId });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const productName = name.trim();
    if (!productName) return setNameError(fields.kind === "book" ? "Add the title." : "Say what it is, for example Chicken curry.");
    setNameError(undefined);
    const read = readDraft(fields, draft);
    if (!read.ok) return setError(read.error);
    const details = isWine ? fromDraft(wine) : null;
    if (details && !details.ok) return setError(details.error);
    const bookDetails = isBook ? isbnForSave(book) : undefined;
    const problem = bookDetails ? checkDetails(bookDetails) : null;
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const { item, movementId } = await addItem({
        locationId: place.id,
        ...read.values,
        productName: productName.slice(0, 120),
        brand: read.values.brand ?? undefined,
        category: read.values.category ?? undefined,
        notes: read.values.notes ?? undefined,
        imagePath: photo.state === "read" ? (photo.shots[0]?.path ?? null) : null,
        wine: details?.ok ? details.wine : undefined,
        details: bookDetails,
      });
      // The front photo stays with the item; the back and side photos were only for reading.
      if (photo.state === "read") void discardLabelPhoto(...photo.shots.slice(1).map((s) => s.path));
      reset();
      onAdded(item, movementId);
      onClose();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  const reading = photo.state === "reading";

  return (
    <Sheet open={open} onClose={close} title={places && onPickPlace ? "Add something" : `Add to ${place.name}`}>
      <form onSubmit={save} className="flex max-h-[75dvh] flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-x-none" noValidate>
        <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onPhoto} />
        {consentSheet}

        {places && onPickPlace && places.length > 1 ? (
          <fieldset className="min-w-0">
            <legend className="mb-1.5 text-sm font-bold">Where is it going?</legend>
            <div className="flex gap-1.5 overflow-x-auto overscroll-x-contain pb-1" role="radiogroup" aria-label="Place">
              {places.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  role="radio"
                  aria-checked={p.id === place.id}
                  onClick={() => {
                    setChosePlace(true);
                    setMovedTo(null);
                    onPickPlace(p);
                  }}
                  className={`min-h-10 shrink-0 rounded-full border px-3.5 text-sm font-semibold ${
                    p.id === place.id ? "border-fg bg-fg text-bg" : "border-line bg-card text-fg"
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
            {movedTo && movedTo === place.name ? <p className="mt-1 text-[13px] text-mute">{movedTo}, where you kept it last time.</p> : null}
          </fieldset>
        ) : null}

        {photo.state === "none" && onMany && !FOOD_PLACES.includes(place.type) && !isBook ? <ManyCard onClick={() => { close(); onMany(); }} /> : null}

        {isBook && photo.state === "none" ? (
          <>
            <BookFinder picked={picked} onFound={applyBook} onPhoto={() => takePhoto(false)} />
            {onMany && !picked ? <ManyCard onClick={() => { close(); onMany(); }} quiet /> : null}
          </>
        ) : photo.state === "none" ? (
          <button
            type="button"
            onClick={() => takePhoto(false)}
            className="lift flex items-center gap-3.5 rounded-2xl border border-line bg-sunk/60 p-3.5 text-left"
          >
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-tape text-on-tape" aria-hidden="true">
              <IconCamera className="size-6" />
            </span>
            <span className="min-w-0">
              <span className="block font-display text-[15px] font-bold">{fields.scanTitle}</span>
              <span className="block text-[13px] text-mute">{fields.scanBlurb}</span>
            </span>
          </button>
        ) : (
          <div className="flex items-start gap-3.5 rounded-2xl border border-line bg-sunk/60 p-3" aria-live="polite">
            <PhotoStack previews={shownPreviews(photo)} />
            <div className="min-w-0 flex-1">
              {photo.state === "reading" ? (
                <p className="flex items-center gap-2 font-display text-[15px] font-bold">
                  <Spinner /> {photo.adding ? "Reading both sides…" : "Reading the label…"}
                </p>
              ) : photo.state === "read" ? (
                <>
                  <p className="font-display text-[15px] font-bold">Filled in from {photo.shots.length > 1 ? `${photo.shots.length} photos` : "your photo"}</p>
                  <p className="text-[13px] text-mute">
                    {photo.note
                      ? photo.note
                      : !photo.hasDate && photo.shots.length < MAX_SHOTS
                        ? isWine
                          ? "No year found. If it's on the neck or the back label, add a photo of that."
                          : "No date found. If it's on the back or the lid, add a photo of that."
                        : photo.check.length
                          ? "Check the highlighted fields, then add it."
                          : "Have a quick look, then add it."}
                  </p>
                </>
              ) : (
                <p className="text-[13px]">{photo.state === "failed" ? photo.message : null}</p>
              )}
              {photo.state !== "reading" ? (
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold">
                  {photo.state === "read" && photo.shots.length < MAX_SHOTS ? (
                    <button type="button" className="text-go" onClick={() => takePhoto(true)}>
                      {photo.shots.length === 1 ? "+ Add the back" : "+ Add another side"}
                    </button>
                  ) : null}
                  <button type="button" className={photo.state === "read" ? "text-mute" : "text-go"} onClick={() => takePhoto(false)}>
                    {photo.state === "read" ? "Start again" : "Try another photo"}
                  </button>
                  <button type="button" className="text-mute" onClick={dropPhoto}>
                    {photo.state === "read" && photo.shots.length > 1 ? "Remove photos" : "Remove photo"}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {photo.state === "none" && onMany && FOOD_PLACES.includes(place.type) ? <ManyCard onClick={() => { close(); onMany(); }} quiet /> : null}

        <Field
          label={fields.nameLabel}
          placeholder={isWine ? "e.g. Rioja Reserva" : placeType(fieldType ?? place.type).thing}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          autoComplete="off"
          enterKeyHint="next"
          error={nameError}
          check={check.has("product_name")}
          hint={check.has("product_name") ? CHECK_HINT : undefined}
          disabled={reading}
        />

        {isBook ? (
          <>
            <BookSuggestions title={name} picked={!!picked} onPick={applyBook} />
            <DetailFields fields={fields} draft={draft} onChange={setDraft} check={check} skip={["section"]} notes={false} />
            <ReadingChips details={book} onChange={setBook} />
          </>
        ) : (
          <AmountFields fields={fields} draft={draft} onChange={setDraft} check={check} disabled={reading} />
        )}
        {isWine ? <WineMain draft={wine} onChange={setWine} check={check} guessed={guessed} disabled={reading} /> : null}

        {isFreezer ? <FrozenOnField draft={draft} onChange={setDraft} hint="Leave as today if it's going in now." /> : null}

        {more ? (
          <div className="flex flex-col gap-4">
            {isWine ? <WineExtras draft={wine} onChange={setWine} check={check} /> : null}
            {isBook ? <BookExtras details={book} onChange={setBook} /> : null}
            <DetailFields fields={fields} draft={draft} onChange={setDraft} check={check} skip={isBook ? ["frozenOn", "brand"] : ["frozenOn"]} />
            {isBook ? <AmountFields fields={fields} draft={draft} onChange={setDraft} /> : null}
          </div>
        ) : (
          <button type="button" onClick={() => setMore(true)} className="self-start text-sm font-bold text-go">
            {fields.moreLabel}
          </button>
        )}

        {error ? <Notice>{error}</Notice> : null}
        <Button type="submit" busy={busy} disabled={reading}>
          {isWine ? `Add ${bottles(Number(draft.amount) || 1)}` : `Add to ${place.name}`}
        </Button>
      </form>
    </Sheet>
  );
}

function shownPreviews(photo: Photo): string[] {
  if (photo.state === "reading") return photo.previews;
  if (photo.state === "read") return photo.shots.map((s) => s.preview);
  if (photo.state === "failed" && photo.preview) return [photo.preview];
  return [];
}

/** The photos taken so far: the front large, any back or side photos small beneath it. */
function PhotoStack({ previews }: { previews: string[] }) {
  if (!previews.length) return null;
  const [front, ...rest] = previews;
  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={front} alt="Front of the pack" className="size-16 rounded-xl object-cover" />
      {rest.length ? (
        <div className="flex gap-1">
          {rest.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt={i === 0 ? "Back of the pack" : "Another side of the pack"} className="size-[30px] rounded-lg object-cover" />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The way into adding a whole shelf, rail or drawer from one photo. */
function ManyCard({ onClick, quiet = false }: { onClick: () => void; quiet?: boolean }) {
  if (quiet) {
    return (
      <button type="button" onClick={onClick} className="-mt-1 self-start text-sm font-bold text-go">
        + Lots to add? Snap a whole shelf
      </button>
    );
  }
  return (
    <button type="button" onClick={onClick} className="lift flex items-center gap-3.5 rounded-2xl border border-line bg-sunk/60 p-3.5 text-left">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-go text-on-go" aria-hidden="true">
        <IconStack className="size-6" />
      </span>
      <span className="min-w-0">
        <span className="block font-display text-[15px] font-bold">Snap a whole shelf or rail</span>
        <span className="block text-[13px] text-mute">Books, clothes, games: one photo lists everything for you to check, sorted into sections.</span>
      </span>
    </button>
  );
}
