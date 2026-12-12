"use client";

import { useEffect, useRef, useState } from "react";
import { lookUpIsbn, readBarcode, searchBooks, type FoundBook } from "@/lib/books";
import { cleanIsbn, READ_AGAIN, READING, withReading, type ItemDetails, type ReadingStatus } from "@/lib/domain/itemDetails";
import { formatDay, todayIso } from "@/lib/domain/dates";
import { setDetails } from "@/lib/stock";
import type { StockItem } from "@/lib/domain/stock";
import { Field } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Spinner";
import { BookCover } from "@/components/books/Book";
import { IconBarcode } from "@/components/books/BookAdd";
import { StarPicker } from "./WineNotes";

/**
 * The book part of the add and edit forms. Everything is optional: a title is enough to add a book.
 * Barcodes are read on the phone and looked up on Open Library, like the Book Wish List, so they
 * never use the AI reader or anyone's monthly scans.
 */

function Chips<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T | undefined; onChange: (v: T | undefined) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          // Tapping the chosen one again clears it, since none of these have to be answered.
          onClick={() => onChange(value === o.value ? undefined : o.value)}
          className={`min-h-10 rounded-full border px-3.5 text-sm font-bold ${value === o.value ? "border-fg bg-fg text-bg" : "border-line bg-card text-fg"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** "Not read yet / Reading / Finished", filling in today's date for starting or finishing. */
export function ReadingChips({ details, onChange }: { details: ItemDetails; onChange: (d: ItemDetails) => void }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-bold">Reading</legend>
      <Chips<ReadingStatus> options={READING} value={details.reading} onChange={(r) => onChange(withReading(details, r, todayIso()))} label="Reading" />
    </fieldset>
  );
}

/** Rating, would read again, dates, ISBN and a review: the extras behind "+ more". */
export function BookExtras({ details, onChange }: { details: ItemDetails; onChange: (d: ItemDetails) => void }) {
  const set = (patch: Partial<ItemDetails>) => onChange({ ...details, ...patch });
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex min-w-0 flex-col gap-1">
        <legend className="mb-1 text-sm font-bold">Your rating</legend>
        <StarPicker value={details.rating ?? 0} onChange={(n) => set({ rating: n ? (n as ItemDetails["rating"]) : undefined })} />
      </fieldset>
      <fieldset className="flex min-w-0 flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-bold">Would you read it again?</legend>
        <Chips options={READ_AGAIN} value={details.readAgain} onChange={(v) => set({ readAgain: v })} label="Would you read it again?" />
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Started" type="date" value={details.startedOn ?? ""} max={todayIso()} onChange={(e) => set({ startedOn: e.target.value || undefined })} />
        <Field label="Finished" type="date" value={details.finishedOn ?? ""} max={todayIso()} onChange={(e) => set({ finishedOn: e.target.value || undefined })} />
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="font-display text-sm font-bold">Your review</span>
        <textarea
          value={details.review ?? ""}
          onChange={(e) => set({ review: e.target.value })}
          maxLength={2000}
          rows={3}
          placeholder="Optional. What you thought of it, for next time."
          className="w-full rounded-2xl border border-line bg-card px-4 py-3 text-base placeholder:text-mute/80 focus:border-leaf focus:ring-4 focus:ring-leaf/15 focus:outline-none"
        />
      </label>
      <Field
        label="ISBN"
        inputMode="numeric"
        placeholder="Optional, the number by the barcode"
        value={details.isbn ?? ""}
        maxLength={17}
        onChange={(e) => set({ isbn: e.target.value.trim() || undefined })}
      />
    </div>
  );
}

/**
 * Find the book by the barcode on the back. Finding it fills in the title, author, ISBN and cover,
 * all still editable.
 */
export function BookFinder({
  picked,
  onFound,
  onPhoto,
}: {
  /** The book already chosen (its cover shows, and suggestions stop). */
  picked: { title: string; author: string | null; coverId: number | null } | null;
  onFound: (book: FoundBook) => void;
  /** Falls back to photographing the cover with the label reader. */
  onPhoto?: () => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  async function scan(file: File) {
    setNote(null);
    setScanning(true);
    try {
      const isbn = await readBarcode(file);
      if (!isbn) return setNote("Couldn't read a barcode. Try again closer up, or type the title.");
      const book = await lookUpIsbn(isbn);
      if (!book) {
        onFound({ title: "", author: null, coverId: null, year: null, isbn });
        return setNote(`ISBN ${isbn} isn't in the library catalogue. Type the title and it'll be saved with it.`);
      }
      onFound(book);
    } catch {
      setNote("Couldn't reach the library catalogue. Type the title instead.");
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void scan(f);
        }}
      />
      {picked && (picked.coverId || picked.title) ? (
        <div className="flex items-center gap-3.5 rounded-2xl border border-line bg-sunk/60 p-3">
          <BookCover title={picked.title || "Book"} author={picked.author} coverId={picked.coverId} className="w-12 text-[8px]" />
          <p className="min-w-0 flex-1 text-[13px] text-mute">Found in the library catalogue. Check the details, then add it.</p>
          <button type="button" className="shrink-0 text-sm font-bold text-go" onClick={() => camera.current?.click()}>
            Scan again
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => camera.current?.click()} disabled={scanning} className="lift flex items-center gap-3.5 rounded-2xl border border-line bg-sunk/60 p-3.5 text-left">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-tape text-on-tape" aria-hidden="true">
            {scanning ? <Spinner /> : <IconBarcode className="size-6" />}
          </span>
          <span className="min-w-0">
            <span className="block font-display text-[15px] font-bold">{scanning ? "Looking it up…" : "Scan the barcode"}</span>
            <span className="block text-[13px] text-mute">On the back of the book. We&apos;ll fill in the title, author and cover. Or just type the title below.</span>
          </span>
        </button>
      )}
      {note ? (
        <p role="status" className="text-[13px] text-mute">
          {note}
        </p>
      ) : null}
      {onPhoto && !picked ? (
        <button type="button" onClick={onPhoto} className="-mt-0.5 self-start text-sm font-bold text-go">
          + No barcode? Photograph the cover
        </button>
      ) : null}
    </div>
  );
}

/** Books from the library catalogue matching the title as it's typed, to pick one and fill in the rest. */
export function BookSuggestions({ title, picked, onPick }: { title: string; picked: boolean; onPick: (b: FoundBook) => void }) {
  const [found, setFound] = useState<{ q: string; books: FoundBook[] } | null>(null);
  const q = title.trim();
  const searching = !picked && q.length >= 3;

  useEffect(() => {
    if (!searching) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      searchBooks(q, ctl.signal)
        .then((books) => setFound({ q, books: books.slice(0, 4) }))
        .catch(() => {});
    }, 450);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, searching]);

  const books = searching && found?.q === q ? found.books : [];
  if (!books.length) return null;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-card" aria-label="Books with that title">
      {books.map((b) => (
        <li key={`${b.title}|${b.author}|${b.coverId}`}>
          <button type="button" onClick={() => onPick(b)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-sunk">
            <BookCover title={b.title} author={b.author} coverId={b.coverId} look={false} className="w-8 text-[7px]" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[14px] font-semibold">{b.title}</span>
              <span className="truncate text-[13px] text-mute">{[b.author, b.year].filter(Boolean).join(" · ") || "Author not known"}</span>
            </span>
            <span className="shrink-0 text-sm font-bold text-go">Use</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Tidies the typed ISBN before saving; null when it isn't a valid one. */
export function isbnForSave(details: ItemDetails): ItemDetails {
  if (!details.isbn) return details;
  return { ...details, isbn: cleanIsbn(details.isbn) ?? details.isbn };
}

/**
 * A book's reading status, rating and review on its details sheet. Taps save straight away, so
 * marking a book finished and giving it stars is two taps, no form.
 */
export function BookSummary({ item, onSaved }: { item: StockItem; onSaved?: (after: StockItem) => void }) {
  const [details, setLocal] = useState<ItemDetails>(item.details ?? {});
  const [error, setError] = useState<string | null>(null);

  async function save(next: ItemDetails) {
    const before = details;
    setLocal(next);
    setError(null);
    try {
      onSaved?.(await setDetails(item.id, next));
    } catch {
      setLocal(before);
      setError("Couldn't save that. Check your connection and try again.");
    }
  }

  const dates = [details.startedOn ? `Started ${formatDay(details.startedOn)}` : null, details.finishedOn ? `finished ${formatDay(details.finishedOn)}` : null]
    .filter(Boolean)
    .join(", ");
  const again = READ_AGAIN.find((r) => r.value === details.readAgain);
  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-card p-4">
      <ReadingChips details={details} onChange={save} />
      <div className="flex flex-col gap-1">
        <p className="text-sm font-bold">Your rating</p>
        <StarPicker value={details.rating ?? 0} onChange={(n) => save({ ...details, rating: n ? (n as ItemDetails["rating"]) : undefined })} />
      </div>
      {dates || again ? (
        <p className="text-[13px] text-mute">{[dates ? dates.charAt(0).toUpperCase() + dates.slice(1) : null, again ? `Read again: ${again.label.toLowerCase()}` : null].filter(Boolean).join(" · ")}</p>
      ) : null}
      {details.review ? <p className="text-sm whitespace-pre-line">{details.review}</p> : null}
      {details.isbn ? <p className="font-mono text-[12px] text-mute">ISBN {details.isbn}</p> : null}
      {error ? <p className="text-sm text-warn">{error}</p> : null}
    </div>
  );
}
