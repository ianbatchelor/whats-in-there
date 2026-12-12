/**
 * Shopping a list online at a supermarket. No UK supermarket lets another app fill someone's trolley,
 * so we hand over one search at a time: each link opens the supermarket's own app (or site) on the
 * results for that item, and the person taps Add there. Checked 12 Dec 2026: the Sainsbury's, Tesco and
 * Ocado search paths below are in their app-link files, so on an iPhone they open the app; Asda's opens
 * its website.
 */

export type StoreId = "sainsburys" | "tesco" | "ocado" | "asda";

export type Store = { id: StoreId; name: string; search: (term: string) => string };

export const STORES: Store[] = [
  { id: "sainsburys", name: "Sainsbury's", search: (t) => `https://www.sainsburys.co.uk/gol-ui/SearchResults/${encodeURIComponent(t)}` },
  { id: "tesco", name: "Tesco", search: (t) => `https://www.tesco.com/shop/en-GB/search?query=${encodeURIComponent(t)}` },
  { id: "ocado", name: "Ocado", search: (t) => `https://www.ocado.com/search?q=${encodeURIComponent(t)}` },
  { id: "asda", name: "Asda", search: (t) => `https://www.asda.com/groceries/search/${encodeURIComponent(t)}` },
];

export const DEFAULT_STORE: StoreId = "sainsburys";

export const storeById = (id: string | null | undefined): Store => STORES.find((s) => s.id === id) ?? STORES[0]!;

/** A tick typed into the words ("Bread sauce✅"): people mark things they've already sorted that way. */
const TICK = /[✅☑✔✓]️?/u;

export function hasTypedTick(text: string): boolean {
  return TICK.test(text);
}

const AMOUNT =
  /^(?:\d+(?:\.\d+)?\s*(?:x|×)?\s+|an?\s+)?(?:(?:boxe?s?|bottles?|packs?|packets?|bags?|cans?|tins?|jars?|cartons?|tubs?|crates?|cases?|bunch(?:es)?|loa(?:f|ves))\s+of\s+)?/i;

/**
 * What to search for, from the words on the list. "Sprouts, parmesan" is two searches; "Gravy/stock/bisto"
 * is three. Amounts ("6 bottles of"), typed ticks, question marks and anything after one ("Ham? Adam"),
 * and a trailing "for Angus" are left out, since they only confuse a shop's search.
 */
export function searchTerms(text: string): string[] {
  const words = text
    .replace(new RegExp(TICK.source, "gu"), " ")
    .replace(/\?.*$/s, "")
    .replace(/\s+for\s+[A-Z][a-z]+\s*$/, "");
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of words.split(/\s*[,/;]\s*|\s+-\s+/)) {
    const term = part.replace(AMOUNT, "").replace(/[()"]/g, "").replace(/\s+/g, " ").trim();
    if (term.length < 2) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(term);
  }
  return out.length > 0 ? out : [text.trim()].filter(Boolean);
}

/** The list as plain lines for a photo: typed ticks left off, numbered so a long list can go in pages. */
export function photoPages(lines: string[], perPage = 18): string[][] {
  const clean = lines.map((l) => l.replace(new RegExp(TICK.source, "gu"), "").replace(/\s+/g, " ").trim()).filter(Boolean);
  const pages: string[][] = [];
  for (let i = 0; i < clean.length; i += perPage) pages.push(clean.slice(i, i + perPage));
  return pages;
}
