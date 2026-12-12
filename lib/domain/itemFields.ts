import type { LocationType } from "@/lib/household";
import type { StockUnit } from "./quantity";

/**
 * Which details make sense for a thing, by the kind of place it's kept in. One table drives the
 * add form, the edit form and the details sheet, so a book never asks for a use-by date and a
 * freezer never asks for an author.
 *
 * A field that the place wouldn't normally show still appears when the thing already has a value
 * for it (a tin moved from the pantry to the garage keeps its best-before date), so nothing saved
 * is ever hidden or lost by an edit.
 */

export type FieldKind = "freezer" | "food" | "wine" | "medicine" | "book" | "garden" | "keep" | "measured" | "general";

/** The extra details, in the order forms show them. "amount" and the name are always there. */
export type FieldKey = "useBy" | "bestBefore" | "frozenOn" | "packSize" | "brand" | "section";

export type ItemFields = {
  kind: FieldKind;
  /** "What is it?", "Which wine?", "Title". */
  nameLabel: string;
  /** "How much?" for food, "How many?" for things you keep, "Copies" for books. */
  amountLabel: string;
  /** Units offered for how much there is. A single unit hides the picker. */
  units: StockUnit[];
  /** The details shown, with their labels. Missing means not shown. */
  labels: Partial<Record<FieldKey, string>>;
  /** Placeholder for the section field. */
  sectionHint: string;
  /** Placeholder for notes. */
  notesHint: string;
  /** The link that opens the optional details on the add form. */
  moreLabel: string;
  /** What the label photo reads, for the "Scan a label" card. */
  scanTitle: string;
  scanBlurb: string;
  /** Whether a photo that found no date should suggest photographing the back for one. */
  datesOnPack: boolean;
};

const ALL_UNITS: StockUnit[] = ["item", "portion", "pack", "g", "kg", "ml", "l"];
const COUNT_UNITS: StockUnit[] = ["item", "pack"];
const KEEP_UNITS: StockUnit[] = ["item", "pack", "g", "kg", "ml", "l"];

const FOOD_SCAN = { scanTitle: "Scan a label", scanBlurb: "Start with the front. We'll fill in the name, size and dates for you to check.", datesOnPack: true };
const THING_SCAN = { scanTitle: "Take a photo", scanBlurb: "Snap it, or its label. We'll fill in what it is for you to check.", datesOnPack: false };

const PROFILES: Record<FieldKind, ItemFields> = {
  freezer: {
    kind: "freezer",
    nameLabel: "What is it?",
    amountLabel: "How much?",
    units: ALL_UNITS,
    labels: { frozenOn: "Frozen on", useBy: "Use by", bestBefore: "Best before", packSize: "Pack size", brand: "Brand" },
    sectionHint: "Optional",
    notesHint: "Optional, e.g. for Sunday",
    moreLabel: "+ Dates printed on the pack, size, brand, notes",
    ...FOOD_SCAN,
  },
  food: {
    kind: "food",
    nameLabel: "What is it?",
    amountLabel: "How much?",
    units: ALL_UNITS,
    labels: { useBy: "Use by", bestBefore: "Best before", packSize: "Pack size", brand: "Brand" },
    sectionHint: "Optional",
    notesHint: "Optional, e.g. opened on Monday",
    moreLabel: "+ Dates printed on the pack, size, brand, notes",
    ...FOOD_SCAN,
  },
  wine: {
    kind: "wine",
    nameLabel: "Which wine?",
    amountLabel: "How many bottles?",
    units: ["item"],
    labels: { brand: "Producer" },
    sectionHint: "Optional",
    notesHint: "Optional, e.g. From Majestic, £14",
    moreLabel: "+ Grape, region, producer, notes",
    scanTitle: "Scan a label",
    scanBlurb: "Snap the front label. We'll fill in the wine, vintage and when it's best to drink, for you to check.",
    datesOnPack: true,
  },
  medicine: {
    kind: "medicine",
    nameLabel: "What is it?",
    amountLabel: "How many?",
    units: COUNT_UNITS,
    labels: { useBy: "Expires", brand: "Brand" },
    sectionHint: "Optional",
    notesHint: "Optional, e.g. who it's for, or the dose",
    moreLabel: "+ Expiry date, brand, notes",
    scanTitle: "Scan the box",
    scanBlurb: "Snap the front, then the end flap. We'll fill in the name and expiry date for you to check.",
    datesOnPack: true,
  },
  book: {
    kind: "book",
    nameLabel: "Title",
    amountLabel: "Copies",
    units: ["item"],
    labels: { brand: "Author", section: "Genre" },
    sectionHint: "Optional, e.g. Crime or Cookery",
    notesHint: "Optional",
    moreLabel: "+ Rating, review, dates, genre, ISBN, copies",
    scanTitle: "Photograph the cover",
    scanBlurb: "We'll fill in the title and author for you to check.",
    datesOnPack: false,
  },
  garden: {
    kind: "garden",
    nameLabel: "What is it?",
    amountLabel: "How many?",
    units: ["item", "pack"],
    labels: { brand: "Variety or brand", section: "Kind" },
    sectionHint: "Optional, e.g. Bulbs or Herbs",
    notesHint: "Optional, e.g. planted in March",
    moreLabel: "+ Variety, kind, notes",
    ...THING_SCAN,
  },
  keep: {
    kind: "keep",
    nameLabel: "What is it?",
    amountLabel: "How many?",
    units: COUNT_UNITS,
    labels: { brand: "Brand or maker", section: "Section" },
    sectionHint: "Optional, e.g. Coats or Cables",
    notesHint: "Optional",
    moreLabel: "+ Brand, section, notes",
    ...THING_SCAN,
  },
  measured: {
    kind: "measured",
    nameLabel: "What is it?",
    amountLabel: "How much?",
    units: KEEP_UNITS,
    labels: { brand: "Brand or maker", section: "Section", packSize: "Size" },
    sectionHint: "Optional, e.g. Paint or Garden",
    notesHint: "Optional",
    moreLabel: "+ Size, brand, section, notes",
    ...THING_SCAN,
  },
  general: {
    kind: "general",
    nameLabel: "What is it?",
    amountLabel: "How much?",
    units: ALL_UNITS,
    labels: { bestBefore: "Best before", packSize: "Pack size", brand: "Brand", section: "Section" },
    sectionHint: "Optional",
    notesHint: "Optional",
    moreLabel: "+ Date, size, brand, section, notes",
    ...THING_SCAN,
  },
};

const BY_PLACE: Record<LocationType, FieldKind> = {
  freezer: "freezer",
  fridge: "food",
  pantry: "food",
  cupboard: "general",
  wine: "wine",
  medicine: "medicine",
  bookshelf: "book",
  garden: "garden",
  wardrobe: "keep",
  attic: "keep",
  box: "keep",
  toybox: "keep",
  desk: "keep",
  car: "keep",
  garage: "measured",
  shed: "measured",
  other: "general",
};

/** Labels used when a thing has a value for a field its place doesn't normally show. */
const FALLBACK_LABELS: Record<FieldKey, string> = {
  useBy: "Use by",
  bestBefore: "Best before",
  frozenOn: "Frozen on",
  packSize: "Pack size",
  brand: "Brand",
  section: "Section",
};

export type FieldValues = {
  useByDate?: string | null;
  bestBeforeDate?: string | null;
  frozenAt?: string | null;
  weightValue?: number | null;
  brand?: string | null;
  category?: string | null;
  unit?: StockUnit;
};

function has(v: unknown): boolean {
  return v !== null && v !== undefined && v !== "";
}

/**
 * The fields for a thing in a place of this kind. With `values` (an existing thing), any field
 * that already holds something is shown too, and its unit stays on offer.
 */
export function fieldsFor(type: LocationType | undefined, values?: FieldValues): ItemFields {
  const base = PROFILES[type ? BY_PLACE[type] : "general"] ?? PROFILES.general;
  if (!values) return base;
  const labels = { ...base.labels };
  const present: [FieldKey, unknown][] = [
    ["useBy", values.useByDate],
    ["bestBefore", values.bestBeforeDate],
    ["frozenOn", values.frozenAt],
    ["packSize", values.weightValue],
    ["brand", values.brand],
    ["section", values.category],
  ];
  for (const [key, v] of present) if (has(v) && !labels[key]) labels[key] = FALLBACK_LABELS[key];
  const units = values.unit && !base.units.includes(values.unit) ? [...base.units, values.unit] : base.units;
  return { ...base, labels, units };
}

export function shows(fields: ItemFields, key: FieldKey): boolean {
  return !!fields.labels[key];
}

/**
 * The kind of place that decides a thing's fields. A box or shelf inside another place, left as a
 * plain "Box" or "Something else", takes after the place it's in: a shelf in the bookshelf holds books.
 */
export function fieldPlaceType(
  locationId: string | undefined,
  byId: Map<string, { type: LocationType; parentId?: string | null }>,
): LocationType | undefined {
  const p = locationId ? byId.get(locationId) : undefined;
  if (!p) return undefined;
  if ((p.type === "box" || p.type === "other") && p.parentId) return byId.get(p.parentId)?.type ?? p.type;
  return p.type;
}

/** "by Tolkien" for a book's author, otherwise the brand as it is. */
export function brandLine(fields: ItemFields, brand: string | null | undefined): string | null {
  if (!brand) return null;
  return fields.kind === "book" ? `by ${brand}` : brand;
}
