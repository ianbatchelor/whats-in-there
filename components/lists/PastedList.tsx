"use client";

import { useMemo, useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { hasCommas, isPastedList, parsePastedList, type PastedLine } from "@/lib/domain/pastedList";
import { friendlyError } from "@/lib/supabase/errors";

/**
 * For an add box's onPaste: when what's pasted is a whole list, stop it landing in the box (where a
 * one-line field would squash it into one long item) and hand back the text to split. Otherwise null,
 * and the paste goes in as normal.
 */
export function takePastedList(e: React.ClipboardEvent<HTMLInputElement>): string | null {
  const text = e.clipboardData.getData("text/plain") || e.clipboardData.getData("text");
  if (!text || !isPastedList(text)) return null;
  e.preventDefault();
  return text;
}

/** Things with the same aisle together, aisles in the order they came. */
function groups<T extends PastedLine>(rows: T[]) {
  const out: { aisle: string | null; rows: typeof rows }[] = [];
  for (const r of rows) {
    const g = out.find((x) => x.aisle === r.aisle);
    if (g) g.rows.push(r);
    else out.push({ aisle: r.aisle, rows: [r] });
  }
  return out;
}

/**
 * Checking a pasted list before it goes on: one row per thing, under its aisle heading, each one
 * can be unticked or fixed. Used inside the Add sheet, and in its own sheet on the list pages.
 */
export function PastedListReview({
  text,
  maxLength,
  showAisles,
  listName,
  onAdd,
  onCancel,
}: {
  text: string;
  maxLength: number;
  /** The shopping list keeps the headings as aisles; other lists don't have them. */
  showAisles: boolean;
  listName: string;
  onAdd: (lines: PastedLine[]) => Promise<void>;
  onCancel: () => void;
}) {
  const offerCommas = useMemo(() => hasCommas(text), [text]);
  // A single line ("milk, eggs, bread") only makes sense split at its commas.
  const [commas, setCommas] = useState(() => !/\n/.test(text.trim()) && parsePastedList(text).length < 2);
  const parsed = useMemo(() => parsePastedList(text, { commas, maxLength }), [text, commas, maxLength]);
  // Fixes and unticks, by what the line first said, so they survive switching comma splitting on or off.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [off, setOff] = useState<Set<string>>(new Set());
  const rows = parsed.map((l, i) => ({ ...l, text: edits[l.text] ?? l.text, on: !off.has(l.text), i, was: l.text }));
  const chosen = rows.filter((r) => r.on && r.text.trim());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setText = (was: string, t: string) => setEdits((e) => ({ ...e, [was]: t }));
  const setOn = (was: string, on: boolean) =>
    setOff((o) => {
      const next = new Set(o);
      if (on) next.delete(was);
      else next.add(was);
      return next;
    });

  async function add() {
    if (chosen.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await onAdd(chosen.map((r) => ({ text: r.text.trim(), aisle: showAisles ? r.aisle : null })));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const n = chosen.length;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[15px] text-mute">
        That looks like a whole list, so each line will go on <b className="text-fg">{listName}</b> as its own thing. Untick any you don&apos;t want.
      </p>
      {offerCommas ? (
        <label className="flex items-start gap-3 text-[14.5px]">
          <input type="checkbox" checked={commas} onChange={(e) => setCommas(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--color-go)]" />
          <span>
            Split at commas too <span className="text-mute">(&ldquo;Milk, eggs&rdquo; becomes two things)</span>
          </span>
        </label>
      ) : null}
      <div className="flex flex-col gap-3">
        {groups(rows).map((g) => (
          <section key={g.aisle ?? ""} className="flex flex-col gap-1.5">
            {showAisles && g.aisle ? <h3 className="font-display text-[13px] font-bold tracking-wide text-mute uppercase">{g.aisle}</h3> : null}
            <ul className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card">
              {g.rows.map((r) => (
                <li key={r.i} className="flex items-center gap-2 border-b border-line pr-2 pl-3 last:border-b-0">
                  <input
                    type="checkbox"
                    checked={r.on}
                    onChange={(e) => setOn(r.was, e.target.checked)}
                    aria-label={`Add ${r.text}`}
                    className="size-5 shrink-0 accent-[var(--color-go)]"
                  />
                  <input
                    value={r.text}
                    onChange={(e) => setText(r.was, e.target.value)}
                    maxLength={maxLength}
                    aria-label={`Thing ${r.i + 1}`}
                    className={`min-h-11 w-full min-w-0 flex-1 bg-transparent px-1 text-base focus:outline-none ${r.on ? "" : "text-mute line-through"}`}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {error ? <Notice>{error}</Notice> : null}
      <div className="sticky bottom-0 -mx-1 flex flex-col gap-2 bg-bg/95 px-1 pt-2 pb-1 backdrop-blur sm:flex-row-reverse sm:justify-start">
        <Button onClick={add} busy={busy} disabled={n === 0}>
          {n === 0 ? "Nothing ticked" : n === 1 ? "Add 1 thing" : `Add ${n} things`}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** The review in a sheet of its own, for the add box at the top of a list page. */
export function PastedListSheet({
  text,
  onClose,
  ...rest
}: {
  text: string | null;
  onClose: () => void;
  maxLength: number;
  showAisles: boolean;
  listName: string;
  onAdd: (lines: PastedLine[]) => Promise<void>;
}) {
  return (
    <Sheet open={text !== null} onClose={onClose} title="Add a pasted list">
      {text !== null ? <PastedListReview key={text} text={text} onCancel={onClose} {...rest} /> : null}
    </Sheet>
  );
}
