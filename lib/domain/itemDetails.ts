/**
 * Details only some kinds of thing have, kept in stock_items.details (one checked JSON column, see
 * migration 20261212000001_item_details.sql). Books use them today. The database refuses unknown
 * keys and bad values, and this file mirrors those rules so the app can explain a problem first.
 */

export type ReadingStatus = "unread" | "reading" | "finished";
export type ReadAgain = "yes" | "no" | "undecided";

export type ItemDetails = {
  isbn?: string;
  /** Open Library's cover number, when the book was found there. */
  coverId?: number;
  reading?: ReadingStatus;
  rating?: 1 | 2 | 3 | 4 | 5;
  readAgain?: ReadAgain;
  review?: string;
  startedOn?: string;
  finishedOn?: string;
};

export const READING: { value: ReadingStatus; label: string }[] = [
  { value: "unread", label: "Not read yet" },
  { value: "reading", label: "Reading" },
  { value: "finished", label: "Finished" },
];

export const READ_AGAIN: { value: ReadAgain; label: string }[] = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "undecided", label: "Not decided" },
];

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isReading(v: unknown): v is ReadingStatus {
  return v === "unread" || v === "reading" || v === "finished";
}
function isReadAgain(v: unknown): v is ReadAgain {
  return v === "yes" || v === "no" || v === "undecided";
}

/** ISBN-10 or ISBN-13 digits, with spaces and dashes taken out. Null if it isn't one. */
export function cleanIsbn(text: string): string | null {
  const s = text.replace(/[\s-]/g, "").toUpperCase();
  return /^([0-9]{9}[0-9X]|97[89][0-9]{10})$/.test(s) ? s : null;
}

/** From the database row's JSON, ignoring anything unexpected. */
export function fromRow(raw: unknown): ItemDetails {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: ItemDetails = {};
  if (typeof r.isbn === "string") out.isbn = r.isbn;
  if (typeof r.cover_id === "number" && r.cover_id > 0) out.coverId = r.cover_id;
  if (isReading(r.reading)) out.reading = r.reading;
  // The database also allows "4" as text (the demo account's books are stored that way).
  const rating = typeof r.rating === "string" ? Number(r.rating) : r.rating;
  if (typeof rating === "number" && [1, 2, 3, 4, 5].includes(rating)) out.rating = rating as ItemDetails["rating"];
  if (isReadAgain(r.read_again)) out.readAgain = r.read_again;
  if (typeof r.review === "string" && r.review) out.review = r.review;
  if (typeof r.started_on === "string" && DATE.test(r.started_on)) out.startedOn = r.started_on;
  if (typeof r.finished_on === "string" && DATE.test(r.finished_on)) out.finishedOn = r.finished_on;
  return out;
}

/** For saving: the database's names, with empty values left out. */
export function toRow(d: ItemDetails): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (d.isbn) out.isbn = d.isbn;
  if (d.coverId) out.cover_id = d.coverId;
  if (d.reading) out.reading = d.reading;
  if (d.rating) out.rating = d.rating;
  if (d.readAgain) out.read_again = d.readAgain;
  if (d.review?.trim()) out.review = d.review.trim().slice(0, 2000);
  if (d.startedOn) out.started_on = d.startedOn;
  if (d.finishedOn) out.finished_on = d.finishedOn;
  return out;
}

export function hasDetails(d: ItemDetails | undefined): boolean {
  return !!d && Object.keys(toRow(d)).length > 0;
}

export function sameDetails(a: ItemDetails | undefined, b: ItemDetails | undefined): boolean {
  return JSON.stringify(toRow(a ?? {})) === JSON.stringify(toRow(b ?? {}));
}

/** A problem to explain before saving, or null. */
export function checkDetails(d: ItemDetails): string | null {
  if (d.isbn && !cleanIsbn(d.isbn)) return "That ISBN doesn't look right. It's the 10 or 13 digits by the barcode.";
  if (d.startedOn && d.finishedOn && d.startedOn > d.finishedOn) return "The finished date is before the started date.";
  return null;
}

/**
 * Changing the reading status fills in today's date for starting or finishing, if it isn't set.
 * Going back to "not read yet" leaves dates alone: they may be from a first read.
 */
export function withReading(d: ItemDetails, reading: ReadingStatus | undefined, today: string): ItemDetails {
  const next: ItemDetails = { ...d, reading };
  if (reading === "reading" && !d.startedOn) next.startedOn = today;
  if (reading === "finished" && !d.finishedOn) next.finishedOn = d.startedOn && d.startedOn > today ? d.startedOn : today;
  return next;
}

/** "Finished · ★★★★☆", for the line under a book. */
export function readingLine(d: ItemDetails | undefined): string | null {
  if (!d) return null;
  const status = d.reading ? READING.find((r) => r.value === d.reading)!.label : null;
  const stars = d.rating ? "★".repeat(d.rating) + "☆".repeat(5 - d.rating) : null;
  return [status, stars].filter(Boolean).join(" · ") || null;
}
