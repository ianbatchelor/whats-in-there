"use client";

import { useEffect, useState } from "react";
import type { StockItem } from "@/lib/domain/stock";
import { checkRemoval, formatQuantity, isCounted, roundQty } from "@/lib/domain/quantity";
import { formatDay } from "@/lib/domain/dates";
import { lendItem, loadHistory, takeOut, type Movement } from "@/lib/stock";
import { friendlyError } from "@/lib/supabase/errors";
import { Sheet } from "@/components/ui/Sheet";
import { Field } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Stepper } from "./Stepper";
import { bottles, isWine, ItemTile, itemTitle, StatusPill } from "./ItemRow";
import { colourInfo } from "@/lib/domain/wine";
import { WineNotesList, WineRating } from "./WineNotes";
import { itemStatus, printedDate } from "@/lib/domain/status";
import { IconBasket, IconBin, IconCheck, IconHandOver, IconMove, IconPencil } from "@/components/ui/icons";
import { addToList } from "@/lib/shopping";
import { fromStock } from "@/lib/domain/shopping";
import { askBackMessage, isLongLent, lentFor } from "@/lib/domain/lending";
import { EditItemForm } from "./EditItemForm";
import type { LocationType } from "@/lib/household";
import { brandLine, fieldsFor } from "@/lib/domain/itemFields";
import { hasDetails } from "@/lib/domain/itemDetails";
import { BookSummary } from "./BookFields";
import { MovePicker } from "./MovePicker";
import { LendForm } from "./LendForm";

export function TakeOutSheet({
  item,
  placeName,
  keep = false,
  householdId,
  names,
  onClose,
  onTaken,
  onChanged,
  wine = false,
  placeType,
  onUpdated,
}: {
  item: StockItem | null;
  /** After a quick change that leaves the sheet open (a book's reading status or rating). */
  onUpdated?: () => void;
  placeName?: string;
  /** The kind of place it's in (or, for a box, the place the box is in): decides the details shown and asked for. */
  placeType?: LocationType;
  /** It's in a wine rack: bottles, vintage and when to drink it. */
  wine?: boolean;
  /** It's in a place for keeping things (a shelf, a wardrobe), not using them up. */
  keep?: boolean;
  /** Lets things be put on the household's shopping list. */
  householdId?: string;
  names: Map<string, string>;
  onClose: () => void;
  onTaken: (before: StockItem, after: StockItem, amount: number, movementId: string | null) => void;
  /** After an edit or a move: what to tell the person, and the movement to undo (moves only). */
  onChanged: (message: string, movementId: string | null) => void;
}) {
  return (
    <Sheet side open={item !== null} onClose={onClose} title={item ? itemTitle(item, wine ? "wine" : undefined) : ""}>
      {item ? (
        <Body
          key={`${item.id}:${item.version}`}
          item={item}
          placeName={placeName}
          keep={keep}
          householdId={householdId}
          names={names}
          onClose={onClose}
          onTaken={onTaken}
          onChanged={onChanged}
          wine={wine || isWine(item)}
          placeType={placeType}
          onUpdated={onUpdated}
        />
      ) : null}
    </Sheet>
  );
}

function Body({
  item: initial,
  placeName,
  keep,
  householdId,
  names,
  onClose,
  onTaken,
  onChanged,
  wine,
  placeType,
  onUpdated,
}: {
  item: StockItem;
  placeName?: string;
  placeType?: LocationType;
  onUpdated?: () => void;
  wine: boolean;
  keep: boolean;
  householdId?: string;
  names: Map<string, string>;
  onClose: () => void;
  onTaken: (before: StockItem, after: StockItem, amount: number, movementId: string | null) => void;
  onChanged: (message: string, movementId: string | null) => void;
}) {
  // A quick change (a book's reading status) saves straight away; later edits start from that.
  const [item, setItem] = useState(initial);
  const [mode, setMode] = useState<"view" | "edit" | "move" | "lend" | "rate">("view");
  /** Bottles left after opening one, while asking how it was. */
  const [left, setLeft] = useState(0);
  const counted = isCounted(item.unit);
  const qty = roundQty(item.quantity);
  const step = counted && !Number.isInteger(qty) ? 0.5 : 1;
  // One pack, one tin: nothing to choose, so the question is simply whether it's used up.
  const single = counted && qty <= step;
  const [count, setCount] = useState(Math.min(step, qty));
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<Movement[] | null>(null);
  const canList = !keep && !!householdId;
  const [listed, setListed] = useState(false);
  const [rebuy, setRebuy] = useState(false);

  useEffect(() => {
    let active = true;
    loadHistory(item.id)
      .then((h) => active && setHistory(h))
      .catch(() => active && setHistory([]));
    return () => {
      active = false;
    };
  }, [item.id]);

  const amount = counted ? count : roundQty(Number(typed.replace(",", ".")));
  const all = roundQty(amount) === qty;

  async function submit(chosen: number, thrown = false) {
    setError(null);
    const check = checkRemoval(qty, chosen, item.unit);
    if (!check.ok) return setError(friendlyError(check.reason));
    setBusy(true);
    try {
      const { item: after, movementId } = await takeOut(item, chosen, thrown);
      // Ticked "Add it to the shopping list": on the list for next time. The take-out stands either way.
      if (canList && rebuy && !listed) await addToList(householdId!, fromStock(item)).catch(() => {});
      if (thrown) {
        onChanged(`Threw away ${roundQty(chosen) === qty ? item.productName : `${formatQuantity(chosen, item.unit)} of ${item.productName}`}`, movementId);
        onClose();
        return;
      }
      onTaken(item, after, chosen, movementId);
      // A bottle opened: ask how it was before closing. Taking out several at once (a case given away) doesn't ask.
      if (wine && householdId && chosen === 1) {
        setLeft(roundQty(after.quantity));
        setMode("rate");
        setBusy(false);
        return;
      }
      onClose();
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  const addedBy = item.addedBy ? names.get(item.addedBy) : undefined;
  // Things that get used up offer "Add it to the shopping list" as a tick box beside Used it / Threw it away,
  // the same whether it's one pack or some of four portions. Wine keeps its own button.
  const rebuyBox = canList && !listed && !wine;
  const listButton = canList && wine;
  // Anything that gets used up can also end in the bin, whatever its date.
  const mayBin = !keep && !wine && !item.lentTo;

  async function addToShopping() {
    setError(null);
    setBusy(true);
    try {
      await addToList(householdId!, fromStock(item));
      setListed(true);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  const [asked, setAsked] = useState<string | null>(null);
  async function askBack() {
    const text = askBackMessage(item.productName, item.lentTo ?? "");
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setAsked("Message copied. Paste it into a text to them.");
    } catch (err) {
      // Closing the share sheet isn't a failure.
      if ((err as { name?: string })?.name !== "AbortError") setAsked(`Couldn't open sharing. Send them: "${text}"`);
    }
  }

  async function giveBack() {
    setError(null);
    setBusy(true);
    try {
      const after = await lendItem(item, null);
      onChanged(`${after.productName} is back`, null);
      onClose();
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <div className="flex max-h-[75dvh] flex-col gap-4 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
      <div className="flex items-start gap-3.5">
        {item.imagePath ? <ItemTile name={item.productName} imagePath={item.imagePath} size={64} /> : null}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-mute">
            {/* A far-off date would read twice ("6 Dec", then "Best before 6 Dec 2026"), so the pill is only for dates that need acting on. */}
            {itemStatus(item)?.tone === "ok" ? null : <StatusPill item={item} />}
            <span>{[placeName, itemStatus(item)?.detail, item.frozenAt ? printedDate(item) : null].filter(Boolean).join(" · ")}</span>
          </p>
          {wine ? <p className="text-sm text-mute">{[colourInfo(item.wineColour)?.label, item.grape, item.region].filter(Boolean).join(" · ")}</p> : null}
          <p className="text-sm text-mute">
            {[
              wine ? `${bottles(qty)} left` : null,
              // A book is just there; "1 item left" only makes sense for things that get used up.
              wine ? null : keep && counted && qty === 1 ? null : keep ? formatQuantity(qty, item.unit) : `${formatQuantity(qty, item.unit)} left`,
              brandLine(fieldsFor(wine ? "wine" : placeType, item), item.brand),
              item.category && fieldsFor(placeType).kind === "book" ? item.category : null,
              addedBy ? `added by ${addedBy}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {item.notes ? <p className="text-sm">{item.notes}</p> : null}
        </div>
      </div>

      {mode === "rate" && householdId ? (
        <WineRating
          item={item}
          householdId={householdId}
          left={left}
          // The "Opened a bottle" toast with its Undo stays up, so a note saves quietly.
          onDone={onClose}
        />
      ) : mode === "edit" ? (
        <EditItemForm
          item={item}
          wine={wine}
          placeType={placeType}
          onCancel={() => setMode("view")}
          onSaved={(after) => {
            onChanged(`Saved changes to ${after.productName}`, null);
            onClose();
          }}
        />
      ) : mode === "lend" ? (
        <LendForm
          item={item}
          onCancel={() => setMode("view")}
          onLent={(after, to) => {
            onChanged(`Lent ${after.productName} to ${to}`, null);
            onClose();
          }}
        />
      ) : mode === "move" ? (
        <MovePicker
          item={item}
          onCancel={() => setMode("view")}
          onMoved={(after, to, movementId) => {
            onChanged(`Moved ${after.productName} to ${to}`, movementId);
            onClose();
          }}
        />
      ) : (
        <>
          {item.lentTo ? (
            <div
              className={`flex flex-col gap-3 rounded-[var(--radius-card)] border p-3.5 ${isLongLent(item) ? "border-late/30 bg-late-bg" : "border-soon/30 bg-soon-bg"}`}
            >
              <div className="flex items-center gap-3">
                <IconHandOver className={`size-5 shrink-0 ${isLongLent(item) ? "text-late" : "text-soon"}`} />
                <p className="min-w-0 flex-1 text-sm">
                  <b>With {item.lentTo}</b>
                  {item.lentOn ? (
                    <span className="text-mute">
                      {" "}
                      {isLongLent(item)
                        ? `for ${lentFor(item.lentOn)}, since ${formatDay(item.lentOn, { year: false })}`
                        : `since ${formatDay(item.lentOn, { year: false })}`}
                    </span>
                  ) : null}
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="ghost" className="min-h-10 flex-1 px-3" onClick={askBack}>
                  Ask for it back
                </Button>
                <Button variant="ghost" className="min-h-10 flex-1 px-3" busy={busy} onClick={giveBack}>
                  It&apos;s back
                </Button>
              </div>
              {asked ? (
                <p className="text-[13px] text-mute" aria-live="polite">
                  {asked}
                </p>
              ) : null}
            </div>
          ) : null}

          {!wine && (fieldsFor(placeType).kind === "book" || hasDetails(item.details)) ? <BookSummary
              item={item}
              onSaved={(after) => {
                setItem(after);
                onUpdated?.();
              }}
            /> : null}

          <div className={listButton ? "grid grid-cols-2 gap-2" : keep && !item.lentTo ? "grid grid-cols-3 gap-2" : "flex gap-2"}>
            <Button variant="ghost" className="min-h-11 flex-1 px-3" onClick={() => setMode("edit")}>
              <IconPencil className="size-[18px]" /> Edit
            </Button>
            <Button variant="ghost" className="min-h-11 flex-1 px-3" onClick={() => setMode("move")}>
              <IconMove className="size-[18px]" /> Move to…
            </Button>
            {listButton ? (
              <Button variant="ghost" className="col-span-2 min-h-11 px-3" onClick={addToShopping} disabled={busy || listed} aria-live="polite">
                {listed ? <IconCheck className="size-[18px]" /> : <IconBasket className="size-[18px]" />}{" "}
                {listed ? "On the shopping list" : "Add to shopping list"}
              </Button>
            ) : null}
            {keep && !item.lentTo ? (
              <Button variant="ghost" className="min-h-11 flex-1 px-3" onClick={() => setMode("lend")}>
                <IconHandOver className="size-[18px]" /> Lend…
              </Button>
            ) : null}
          </div>

          {/* Things you keep (books, coats) are rarely got rid of, so removing waits behind a quiet line
              instead of a card as big as Reading and Your rating. */}
          <TakeOutWrap keep={keep}>
          <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-card p-4">
            {/* For things you keep, the line above already asks; only a count needs its own question. */}
            {keep && !(counted && qty > step) ? null : (
              <p className="text-sm font-bold">{wine ? (single ? "Opening the last bottle?" : "Opening a bottle?") : keep ? "How many are going?" : single ? "Used it up?" : "How much is gone?"}</p>
            )}
            {counted ? (
              qty > step ? (
                <Stepper value={count} min={step} max={qty} step={step} onChange={setCount} label="Amount to take out" />
              ) : null
            ) : (
              <Field
                label={`Amount in ${item.unit === "l" ? "litres" : item.unit}`}
                inputMode="decimal"
                placeholder={String(qty)}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            )}
            <div className="flex gap-2">
              <Button className="flex-1" variant={keep ? "ghost" : undefined} busy={busy} onClick={() => submit(amount)} disabled={!amount}>
                {wine
                  ? single
                    ? "Opened it"
                    : all
                      ? "Take out all"
                      : amount === 1
                        ? "Opened one"
                        : `Opened ${bottles(amount || 0)}`
                  : keep
                  ? all
                    ? "Remove it"
                    : `Remove ${formatQuantity(amount || 0, item.unit)}`
                  : single
                    ? mayBin
                      ? "Used it"
                      : "Take it out"
                    : all
                      ? mayBin
                        ? "Used it all"
                        : "Take out all"
                      : `${mayBin ? "Used" : "Take out"} ${formatQuantity(amount || 0, item.unit)}`}
              </Button>
              {!all ? (
                // Chooses everything, so Used it and Threw it away both act on all of it.
                <Button variant="ghost" onClick={() => (counted ? setCount(qty) : setTyped(String(qty)))} disabled={busy}>
                  All
                </Button>
              ) : null}
            </div>
            {mayBin && amount ? (
              <Button variant="ghost" className="min-h-11" busy={busy} onClick={() => submit(amount, true)}>
                <IconBin className="size-[18px]" /> {all ? "Threw it away" : `Threw ${formatQuantity(amount, item.unit)} away`}
              </Button>
            ) : null}
            {rebuyBox ? (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
                <input type="checkbox" checked={rebuy} onChange={(e) => setRebuy(e.target.checked)} className="size-5 accent-[var(--color-go)]" />
                Add it to the shopping list
              </label>
            ) : null}
            {all || mayBin ? (
              <p className="text-xs text-mute">
                {keep
                  ? "Given away, sold or gone? It moves to history. You can undo straight after."
                  : mayBin
                    ? all
                      ? "Either way it moves to history. You can undo straight after."
                      : "You can undo straight after."
                    : "It will move to history as used up. You can undo straight after."}
              </p>
            ) : null}
          </div>

          </TakeOutWrap>

          {error ? <Notice>{error}</Notice> : null}

          {wine && householdId ? <WineNotesList item={item} householdId={householdId} names={names} /> : null}

          <section aria-labelledby="hist-h" className="flex flex-col gap-2">
            <h3 id="hist-h" className="text-[13px] font-semibold text-mute">
              History
            </h3>
            {history === null ? (
              <div className="h-10 animate-pulse rounded-xl bg-card" />
            ) : (
              <ol className="flex flex-col gap-1.5 text-sm">
                {history.map((m) => (
                  <li key={m.id} className="flex justify-between gap-3">
                    <span>{describe(m, item, names)}</span>
                    <span className="shrink-0 font-mono text-[12px] text-mute">{formatDay(m.at.slice(0, 10), { year: false })}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function describe(m: Movement, item: StockItem, names: Map<string, string>): string {
  const who = (m.actor && names.get(m.actor)) || "Someone";
  const amount = formatQuantity(Math.abs(m.delta), item.unit);
  switch (m.action) {
    case "add":
      return `${who} added ${amount}`;
    case "remove":
      return m.thrown ? `${who} threw away ${amount}` : `${who} took out ${amount}`;
    case "undo":
      return `${who} undid a change`;
    case "lend":
      return m.person ? `${who} lent it to ${m.person}` : `${who} lent it out`;
    case "return":
      return m.person ? `${who} marked it back from ${m.person}` : `${who} marked it back`;
    case "move":
      return m.toLocationId === item.locationId ? `${who} moved it here` : `${who} moved it`;
    default:
      return m.edited && m.delta === 0 ? `${who} edited the details` : `${who} changed it to ${formatQuantity(m.after, item.unit)}`;
  }
}

function TakeOutWrap({ keep, children }: { keep: boolean; children: React.ReactNode }) {
  if (!keep) return <>{children}</>;
  return (
    <details className="group">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 text-[14px] font-semibold text-mute hover:text-fg [&::-webkit-details-marker]:hidden">
        Not keeping it any more?
        <span aria-hidden="true" className="transition group-open:rotate-90">›</span>
      </summary>
      <div className="mt-1">{children}</div>
    </details>
  );
}
