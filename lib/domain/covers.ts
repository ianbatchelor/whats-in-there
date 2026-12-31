import type { LocationType } from "@/lib/household";
import { itemKind } from "./itemKind";

/** Sections that mean "this is a book" wherever it's kept. */
const BOOK_SECTION = /\b(books?|fiction|non-fiction|novels?|crime|thrillers?|sci-fi|fantasy|children's|biography|memoir|poetry|cookery|cookbooks?|classics|young adult|graphic novels?)\b/i;
/** Things that live on bookshelves but aren't books, so they never go looking for a book cover. */
const NOT_BOOKS = /\b(games?|board games?|puzzles?|films?|dvds?|blu-?rays?|music|albums?|vinyl|records?|cds?|photos?|ornaments?|plants?)\b/i;

/** Names that say "not a book" even on a bookshelf. Narrow on purpose: "The Hunger Games" is a book. */
const NOT_BOOK_NAMES = /\b(photo albums?|photos|dvds?|blu-?rays?|vinyl|cds?|board games?|jigsaws?)\b/i;

/**
 * Whether to look for a book cover for this thing. On a bookshelf, anything that isn't plainly
 * something else; elsewhere, only things filed under a book section ("Fiction", "Cookery").
 */
export function isBook(item: { productName: string; category: string | null }, placeType: LocationType | undefined): boolean {
  const section = item.category ?? "";
  if (NOT_BOOKS.test(section)) return false;
  if (BOOK_SECTION.test(section)) return true;
  if (placeType !== "bookshelf" || NOT_BOOK_NAMES.test(item.productName)) return false;
  const kind = itemKind(item.productName, item.category);
  return kind === "paper" || kind === "thing";
}

/** What's sent to Open Library for a cover, and the key the answer is remembered under. */
export function bookQuery(title: string, author: string | null): { key: string; title: string; author: string | null } {
  const t = title.replace(/\s+/g, " ").trim().slice(0, 120);
  // "Tolkien and others" was written by the app, not the book: only the first name is looked up.
  const a = author?.replace(/\s+and others$/i, "").split(/\s+and\s+|,|;|&/)[0]?.trim().slice(0, 60) || null;
  return { key: `${t}|${a ?? ""}`.toLowerCase(), title: t, author: a };
}

/** Open Library's search fields that let us pick an English edition's cover. Send with `lang=en`. */
export const COVER_FIELDS = "key,cover_i,editions,editions.cover_i,editions.language";

export type CoverDoc = { key?: unknown; cover_i?: unknown; editions?: { docs?: { cover_i?: unknown; language?: unknown }[] } };

/** One entry from Open Library's list of a book's editions (/works/OL…W/editions.json). */
export type EditionEntry = { covers?: unknown; languages?: unknown };

function coverId(v: unknown): number | null {
  return typeof v === "number" && v > 0 ? v : null;
}

/**
 * The cover of the English edition Open Library's search picked, when it picked one with a cover.
 * Asked with `lang=en`, the edition it returns is an English one whenever the book has one, but
 * that edition often has no picture. Editions that don't say their language don't count.
 */
export function englishCoverId(doc: CoverDoc | undefined | null): number | null {
  const edition = doc?.editions?.docs?.[0];
  const langs = Array.isArray(edition?.language) ? edition.language : [];
  return langs.includes("eng") ? coverId(edition?.cover_i) : null;
}

/** The first English edition in a book's list of editions that has a cover. */
export function englishEditionCover(entries: EditionEntry[] | undefined | null): number | null {
  for (const e of entries ?? []) {
    const langs = Array.isArray(e.languages) ? e.languages : [];
    const english = langs.some((l) => typeof l === "object" && l !== null && (l as { key?: unknown }).key === "/languages/eng");
    if (!english || !Array.isArray(e.covers)) continue;
    const id = e.covers.map(coverId).find((c) => c !== null);
    if (id) return id;
  }
  return null;
}

/** The book's usual cover: whichever edition Open Library shows first, in any language. */
export function anyCoverId(doc: CoverDoc | undefined | null): number | null {
  return coverId(doc?.cover_i);
}

/** The book's Open Library work key ("/works/OL123W"), used to list its editions. */
export function workKey(doc: CoverDoc | undefined | null): string | null {
  const k = doc?.key;
  return typeof k === "string" && /^\/works\/OL\d+W$/.test(k) ? k : null;
}

const COVER_COLOURS = ["#183f32", "#7a3b2e", "#4d5b6a", "#8a5a33", "#5d4a85", "#3e6a7a", "#9a6b1f", "#6b3a4f"];

/** The cloth colour of a drawn cover, the same for a title wherever it's shown (shelf, list, Lent out). */
export function coverColour(title: string): string {
  let h = 0;
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COVER_COLOURS[h % COVER_COLOURS.length]!;
}
