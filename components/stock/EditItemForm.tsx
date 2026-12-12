"use client";

import { useState } from "react";
import type { LocationType } from "@/lib/household";
import type { StockItem } from "@/lib/domain/stock";
import { roundQty } from "@/lib/domain/quantity";
import { fieldsFor } from "@/lib/domain/itemFields";
import { updateItem } from "@/lib/stock";
import { friendlyError } from "@/lib/supabase/errors";
import { Field } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { AmountFields, DetailFields, readDraft, type ItemDraft } from "./ItemFields";
import { fromDraft, toDraft, WineExtras, WineMain } from "./WineFields";
import { BookExtras, isbnForSave, ReadingChips } from "./BookFields";
import { checkDetails, hasDetails, sameDetails, type ItemDetails } from "@/lib/domain/itemDetails";

function draftOf(item: StockItem): ItemDraft {
  return {
    unit: item.unit,
    amount: String(roundQty(item.quantity)),
    useBy: item.useByDate ?? "",
    bestBefore: item.bestBeforeDate ?? "",
    frozenAt: item.frozenAt ?? "",
    size: item.weightValue ? String(item.weightValue) : "",
    sizeUnit: item.weightUnit ?? "g",
    brand: item.brand ?? "",
    category: item.category ?? "",
    notes: item.notes ?? "",
  };
}

/**
 * Change any detail of something already added: a misread name, a date, how much there is. Only the
 * details that suit the place are offered (a book has an author and a genre, not a use-by date),
 * plus any detail the thing already has.
 */
export function EditItemForm({
  item,
  onSaved,
  onCancel,
  placeType,
  wine: isWine = false,
}: {
  item: StockItem;
  onSaved: (after: StockItem) => void;
  onCancel: () => void;
  /** The kind of place it's in, which decides the details asked for. */
  placeType?: LocationType;
  /** A bottle of wine: asks about vintage, colour and when to drink it instead of dates and pack size. */
  wine?: boolean;
}) {
  const fields = fieldsFor(isWine ? "wine" : placeType, item);
  const [wine, setWine] = useState(() => toDraft(item));
  const [name, setName] = useState(item.productName);
  const [draft, setDraft] = useState<ItemDraft>(() => draftOf(item));
  const isBook = fields.kind === "book" || hasDetails(item.details);
  const [detailsState, setDetailsState] = useState<ItemDetails>(() => item.details ?? {});
  const [nameError, setNameError] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const productName = name.trim();
    if (!productName) return setNameError(fields.kind === "book" ? "Add the title." : "Say what it is, for example Chicken curry.");
    setNameError(undefined);
    const read = readDraft(fields, draft);
    if (!read.ok) return setError(read.error === "Enter how much there is." ? "Enter how much there is. To clear it out, use Take out instead." : read.error);
    const details = isWine ? fromDraft(wine) : null;
    const bookDetails = detailsState;
    if (details && !details.ok) return setError(details.error);
    const book = isBook ? isbnForSave(bookDetails) : null;
    const problem = book ? checkDetails(book) : null;
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const after = await updateItem(item, {
        ...read.values,
        productName: productName.slice(0, 120),
        wine: details?.ok ? details.wine : undefined,
        details: book && !sameDetails(book, item.details) ? book : undefined,
      });
      onSaved(after);
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4" noValidate>
      <Field label={fields.nameLabel} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" error={nameError} />
      {isBook ? null : <AmountFields fields={fields} draft={draft} onChange={setDraft} allowHalves />}
      {isWine ? (
        <>
          <WineMain draft={wine} onChange={setWine} />
          <WineExtras draft={wine} onChange={setWine} />
        </>
      ) : null}
      <DetailFields fields={fields} draft={draft} onChange={setDraft} />
      {isBook ? (
        <>
          <ReadingChips details={detailsState} onChange={setDetailsState} />
          <BookExtras details={detailsState} onChange={setDetailsState} />
          <AmountFields fields={fields} draft={draft} onChange={setDraft} allowHalves />
        </>
      ) : null}

      {error ? <Notice>{error}</Notice> : null}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" busy={busy}>
          Save changes
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
