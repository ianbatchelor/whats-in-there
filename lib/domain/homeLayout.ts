import type { LocationType } from "@/lib/household";

/**
 * How one person likes their Home: the kinds of place shown first, the ones they've hidden, and
 * what they said they mainly use the app for. It only changes what Home shows. Hidden places and
 * everything in them are still there in search, lists, the places page and for everyone else.
 */
export type HomeLayout = {
  /** Kinds of place in the order chosen. Kinds not listed follow, in the order they were added. */
  order: LocationType[];
  hidden: LocationType[];
  interests: Interest[];
};

export const EMPTY_LAYOUT: HomeLayout = { order: [], hidden: [], interests: [] };

export type Interest = "food" | "books" | "wine" | "clothes" | "garden" | "storage" | "medicine" | "toys" | "desk";

/** "What's it mainly for?" Each interest brings the kinds of place that go with it. */
export const INTERESTS: { value: Interest; label: string; types: LocationType[] }[] = [
  { value: "food", label: "Food", types: ["freezer", "fridge", "pantry", "cupboard"] },
  { value: "books", label: "Books", types: ["bookshelf"] },
  { value: "wine", label: "Wine", types: ["wine"] },
  { value: "clothes", label: "Clothes", types: ["wardrobe"] },
  { value: "garden", label: "Gardening", types: ["garden", "shed"] },
  { value: "storage", label: "Storage and tools", types: ["attic", "garage", "box", "car"] },
  { value: "medicine", label: "Medicines", types: ["medicine"] },
  { value: "toys", label: "Toys", types: ["toybox"] },
  { value: "desk", label: "Home office", types: ["desk"] },
];

const ALL_TYPES: readonly LocationType[] = [
  "freezer", "fridge", "pantry", "cupboard", "wine", "attic", "garage", "shed", "wardrobe", "garden", "box",
  "bookshelf", "toybox", "desk", "medicine", "car", "other",
];

function isType(v: unknown): v is LocationType {
  return typeof v === "string" && (ALL_TYPES as readonly string[]).includes(v);
}
function isInterest(v: unknown): v is Interest {
  return typeof v === "string" && INTERESTS.some((i) => i.value === v);
}

/** From what was saved, keeping only values the app knows, each once. */
export function readLayout(raw: unknown): HomeLayout {
  if (!raw || typeof raw !== "object") return EMPTY_LAYOUT;
  const r = raw as Record<string, unknown>;
  const list = <T>(v: unknown, ok: (x: unknown) => x is T): T[] => (Array.isArray(v) ? [...new Set(v.filter(ok))] : []);
  return { order: list(r.order, isType), hidden: list(r.hidden, isType), interests: list(r.interests, isInterest) };
}

/** The kinds of place that go with these interests, in the order the interests are listed. */
export function typesFor(interests: Interest[]): LocationType[] {
  return [...new Set(INTERESTS.filter((i) => interests.includes(i.value)).flatMap((i) => i.types))];
}

/**
 * Puts things in the person's order: kinds they placed first, then kinds that match their
 * interests, then the rest as they were. Hidden kinds are left out.
 */
export function arrange<T>(items: T[], typeOf: (t: T) => LocationType, layout: HomeLayout): { shown: T[]; hidden: T[] } {
  const rank = new Map<LocationType, number>();
  layout.order.forEach((t, i) => rank.set(t, i));
  const liked = typesFor(layout.interests);
  liked.forEach((t, i) => (rank.has(t) ? null : rank.set(t, 1000 + i)));
  const at = (t: T) => rank.get(typeOf(t)) ?? 10_000;
  const sorted = items.map((item, i) => ({ item, i })).sort((a, b) => at(a.item) - at(b.item) || a.i - b.i).map((x) => x.item);
  return {
    shown: sorted.filter((t) => !layout.hidden.includes(typeOf(t))),
    hidden: sorted.filter((t) => layout.hidden.includes(typeOf(t))),
  };
}

/** Moves a kind up or down among the kinds on show, writing out the whole order so it stays put. */
export function move(layout: HomeLayout, current: LocationType[], type: LocationType, by: -1 | 1): HomeLayout {
  const order = [...current];
  const i = order.indexOf(type);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return layout;
  [order[i], order[j]] = [order[j]!, order[i]!];
  return { ...layout, order };
}

export function setHidden(layout: HomeLayout, type: LocationType, hidden: boolean): HomeLayout {
  const rest = layout.hidden.filter((t) => t !== type);
  return { ...layout, hidden: hidden ? [...rest, type] : rest };
}

export function isDefault(layout: HomeLayout): boolean {
  return layout.order.length === 0 && layout.hidden.length === 0;
}
