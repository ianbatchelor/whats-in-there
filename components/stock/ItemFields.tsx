"use client";

import type { ExtractField } from "@/lib/domain/extraction";
import { isCounted, roundQty, type StockUnit } from "@/lib/domain/quantity";
import { todayIso } from "@/lib/domain/dates";
import { shows, type FieldKey, type ItemFields } from "@/lib/domain/itemFields";
import { Field } from "@/components/ui/Field";
import { Stepper } from "./Stepper";

/**
 * The parts of the add and edit forms that change with the kind of place: how much there is, and
 * the optional details. Which ones appear comes from `fieldsFor` (lib/domain/itemFields.ts).
 */

export const UNIT_LABELS: Record<StockUnit, string> = { item: "Items", portion: "Portions", pack: "Packs", g: "g", kg: "kg", ml: "ml", l: "litres" };
export const SIZE_UNITS: StockUnit[] = ["g", "kg", "ml", "l"];
const CHECK_HINT = "From the photo. Worth a quick check.";

/** What someone has typed so far. Strings, as typed; `readDraft` turns them into values. */
export type ItemDraft = {
  unit: StockUnit;
  amount: string;
  useBy: string;
  bestBefore: string;
  frozenAt: string;
  size: string;
  sizeUnit: StockUnit;
  brand: string;
  category: string;
  notes: string;
};

export const EMPTY_DRAFT: ItemDraft = {
  unit: "item",
  amount: "1",
  useBy: "",
  bestBefore: "",
  frozenAt: "",
  size: "",
  sizeUnit: "g",
  brand: "",
  category: "",
  notes: "",
};

export type DraftValues = {
  quantity: number;
  unit: StockUnit;
  useByDate: string | null;
  bestBeforeDate: string | null;
  frozenAt: string | null;
  weightValue: number | null;
  weightUnit: StockUnit | null;
  brand: string | null;
  category: string | null;
  notes: string | null;
};

/**
 * Checks the draft and turns it into values to save. A detail the form isn't showing is saved as
 * empty: it is only hidden when it was empty to begin with (see `fieldsFor`).
 */
export function readDraft(fields: ItemFields, d: ItemDraft): { ok: true; values: DraftValues } | { ok: false; error: string } {
  const quantity = roundQty(Number(d.amount.replace(",", ".")));
  if (!Number.isFinite(quantity) || quantity <= 0) return { ok: false, error: "Enter how much there is." };
  const on = (k: FieldKey) => shows(fields, k);
  const sizeValue = on("packSize") && d.size.trim() ? roundQty(Number(d.size.replace(",", "."))) : null;
  if (sizeValue !== null && (!Number.isFinite(sizeValue) || sizeValue <= 0)) return { ok: false, error: "Enter the size as a number, or leave it empty." };
  return {
    ok: true,
    values: {
      quantity,
      unit: d.unit,
      useByDate: (on("useBy") && d.useBy) || null,
      bestBeforeDate: (on("bestBefore") && d.bestBefore) || null,
      frozenAt: (on("frozenOn") && d.frozenAt) || null,
      weightValue: sizeValue,
      weightUnit: sizeValue ? d.sizeUnit : null,
      brand: (on("brand") && d.brand.trim().slice(0, 80)) || null,
      category: (on("section") && d.category.trim().slice(0, 40)) || null,
      notes: d.notes.trim().slice(0, 500) || null,
    },
  };
}

function Chips<T extends string>({ values, value, onChange, label, labelOf, small = false }: { values: T[]; value: T; onChange: (v: T) => void; label: string; labelOf: (v: T) => string; small?: boolean }) {
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1" role="radiogroup" aria-label={label}>
      {values.map((v) => (
        <button
          type="button"
          key={v}
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`${small ? "min-h-9 px-3" : "min-h-10 px-3.5"} shrink-0 rounded-full border text-sm font-bold ${value === v ? "border-fg bg-fg text-bg" : "border-line bg-card text-fg"}`}
        >
          {labelOf(v)}
        </button>
      ))}
    </div>
  );
}

/** "How much?" with a unit picker, or "Copies" with just a stepper when there's only one unit. */
export function AmountFields({
  fields,
  draft,
  onChange,
  check,
  disabled,
  allowHalves = false,
}: {
  fields: ItemFields;
  draft: ItemDraft;
  onChange: (d: ItemDraft) => void;
  check?: Set<ExtractField>;
  disabled?: boolean;
  /** Editing something half used keeps halves on the stepper. */
  allowHalves?: boolean;
}) {
  const { unit, amount } = draft;
  const halves = allowHalves && !Number.isInteger(Number(amount));
  function pickUnit(u: StockUnit) {
    // Counting and measuring don't convert: going from packs to grams asks for the amount again.
    onChange({ ...draft, unit: u, amount: isCounted(u) !== isCounted(unit) ? (isCounted(u) ? "1" : "") : amount });
  }
  return (
    <fieldset className="flex min-w-0 flex-col gap-2" disabled={disabled}>
      <legend className="mb-1.5 text-sm font-bold">{fields.amountLabel}</legend>
      {fields.units.length > 1 ? <Chips values={fields.units} value={unit} onChange={pickUnit} label="Unit" labelOf={(u) => UNIT_LABELS[u]} /> : null}
      {isCounted(unit) ? (
        <Stepper
          value={Number(amount) || 0}
          min={halves ? 0.5 : 1}
          max={999}
          step={halves ? 0.5 : 1}
          onChange={(n) => onChange({ ...draft, amount: String(n) })}
          label={fields.units.length > 1 ? UNIT_LABELS[unit] : fields.amountLabel}
        />
      ) : (
        <Field
          label={`Amount in ${unit === "l" ? "litres" : unit}`}
          inputMode="decimal"
          placeholder={unit === "g" || unit === "ml" ? "500" : "1.5"}
          value={amount}
          onChange={(e) => onChange({ ...draft, amount: e.target.value })}
          check={check?.has("quantity")}
        />
      )}
      {check?.has("quantity") ? <p className="text-sm text-mute">{CHECK_HINT}</p> : null}
    </fieldset>
  );
}

/** The frozen-on date, shown on its own on the add form for freezers. */
export function FrozenOnField({ draft, onChange, hint, label = "Frozen on" }: { draft: ItemDraft; onChange: (d: ItemDraft) => void; hint: string; label?: string }) {
  return <Field label={label} type="date" value={draft.frozenAt} max={todayIso()} onChange={(e) => onChange({ ...draft, frozenAt: e.target.value })} hint={hint} />;
}

/** The optional details for this kind of place, in a fixed order, then notes. */
export function DetailFields({
  fields,
  draft,
  onChange,
  check,
  skip = [],
  frozenHint,
  notes = true,
}: {
  fields: ItemFields;
  draft: ItemDraft;
  onChange: (d: ItemDraft) => void;
  check?: Set<ExtractField>;
  /** Details shown elsewhere on the form. */
  skip?: FieldKey[];
  frozenHint?: string;
  /** Leave notes out (shown elsewhere on the form). */
  notes?: boolean;
}) {
  const on = (k: FieldKey) => shows(fields, k) && !skip.includes(k);
  const set = (patch: Partial<ItemDraft>) => onChange({ ...draft, ...patch });
  const L = fields.labels;
  const dates = (["useBy", "bestBefore"] as const).filter(on);
  return (
    <div className="flex flex-col gap-4">
      {dates.length ? (
        <div className={`grid gap-3 ${dates.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
          {on("useBy") ? (
            <Field
              label={L.useBy!}
              type="date"
              value={draft.useBy}
              onChange={(e) => set({ useBy: e.target.value })}
              check={check?.has("use_by_date")}
              hint={check?.has("use_by_date") ? "Check this date." : undefined}
            />
          ) : null}
          {on("bestBefore") ? (
            <Field
              label={L.bestBefore!}
              type="date"
              value={draft.bestBefore}
              onChange={(e) => set({ bestBefore: e.target.value })}
              check={check?.has("best_before_date")}
              hint={check?.has("best_before_date") ? "Check this date." : undefined}
            />
          ) : null}
        </div>
      ) : null}
      {on("frozenOn") ? (
        <FrozenOnField
          draft={draft}
          onChange={onChange}
          label={L.frozenOn}
          hint={frozenHint ?? (draft.frozenAt ? "Clear it if it's been taken out of the freezer to defrost." : "Only for things in a freezer.")}
        />
      ) : null}
      {on("packSize") ? (
        <div className="flex min-w-0 flex-col gap-2">
          <Field
            label={L.packSize!}
            inputMode="decimal"
            placeholder="Optional, e.g. 750"
            value={draft.size}
            onChange={(e) => set({ size: e.target.value })}
            check={check?.has("weight")}
            hint={check?.has("weight") ? CHECK_HINT : undefined}
          />
          <Chips values={SIZE_UNITS} value={draft.sizeUnit} onChange={(u) => set({ sizeUnit: u })} label={`${L.packSize} unit`} labelOf={(u) => (u === "l" ? "litres" : u)} small />
        </div>
      ) : null}
      {on("brand") ? (
        <Field
          label={L.brand!}
          placeholder="Optional"
          value={draft.brand}
          onChange={(e) => set({ brand: e.target.value })}
          maxLength={80}
          check={check?.has("brand")}
          hint={check?.has("brand") ? CHECK_HINT : undefined}
        />
      ) : null}
      {on("section") ? (
        <Field label={L.section!} placeholder={fields.sectionHint} value={draft.category} onChange={(e) => set({ category: e.target.value })} maxLength={40} />
      ) : null}
      {notes ? <Field label="Notes" placeholder={fields.notesHint} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={500} /> : null}
    </div>
  );
}
