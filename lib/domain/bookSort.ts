import { surname, titleKey } from "./manyItems";

/**
 * How a bookshelf is ordered. "kind" is the bookshop layout (Fiction, Crime… sections, by author
 * within each); the others put the whole shelf in one order, with A, B, C… headings on a big one.
 */
export type BookSort = "kind" | "author" | "title" | "newest";

export const BOOK_SORTS: { value: BookSort; label: string }[] = [
  { value: "kind", label: "Kind of book" },
  { value: "author", label: "Author" },
  { value: "title", label: "Title" },
  { value: "newest", label: "Newest added" },
];

export function isBookSort(v: unknown): v is BookSort {
  return v === "kind" || v === "author" || v === "title" || v === "newest";
}

type Book = { productName: string; brand: string | null; addedAt: string };

/** Surname first, so "Hilary Mantel" files under M. */
function authorKey(b: Book): string {
  return b.brand?.trim() ? surname(b.brand) : "";
}

/** The books in the chosen order. Books with no author go after the rest, by title. */
export function sortBooks<T extends Book>(books: T[], by: BookSort): T[] {
  const list = [...books];
  if (by === "newest") return list.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  if (by === "title") return list.sort((a, b) => titleKey(a.productName).localeCompare(titleKey(b.productName)));
  if (by === "author")
    return list.sort((a, b) => {
      const x = authorKey(a);
      const y = authorKey(b);
      if (!x !== !y) return x ? -1 : 1;
      return x.localeCompare(y) || (a.brand ?? "").localeCompare(b.brand ?? "") || titleKey(a.productName).localeCompare(titleKey(b.productName));
    });
  return list;
}

/** The heading a book sorts under: the first letter of the surname or title, "#" for numbers, "No author" last. */
export function letterOf(b: Book, by: "author" | "title"): string {
  const key = by === "author" ? authorKey(b) : titleKey(b.productName);
  if (!key) return by === "author" ? "No author" : "#";
  const ch = key.normalize("NFD").charAt(0).toLocaleUpperCase("en-GB");
  return /[A-Z]/.test(ch) ? ch : "#";
}

/** Sorted books split under letter headings, in order. */
export function letterSections<T extends Book>(sorted: T[], by: "author" | "title"): { category: string; items: T[] }[] {
  const out: { category: string; items: T[] }[] = [];
  for (const b of sorted) {
    const l = letterOf(b, by);
    const last = out[out.length - 1];
    if (last && last.category === l) last.items.push(b);
    else out.push({ category: l, items: [b] });
  }
  return out;
}
