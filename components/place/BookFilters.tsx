"use client";

import { useState } from "react";
import type { ReadingStatus } from "@/lib/domain/itemDetails";
import { BOOK_SORTS, type BookSort } from "@/lib/domain/bookSort";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { IconSliders, IconStar, IconX } from "@/components/ui/icons";

export type BookFilterState = {
  sort: BookSort;
  reading: ReadingStatus | null;
  stars: number | null;
  category: string | null;
};

type Counts = {
  reading: { value: ReadingStatus; label: string; n: number }[];
  stars: { v: number; n: number }[];
  categories: { name: string; n: number }[];
};

/** "Sorted by kind", "Sorted by author"… as people would say it. */
function sortedBy(sort: BookSort): string {
  return sort === "kind" ? "Sorted by kind" : sort === "newest" ? "Newest first" : `Sorted by ${sort}`;
}

const chip = (on: boolean) =>
  `inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border px-3.5 text-[13px] font-semibold transition ${
    on ? "border-go bg-go text-on-go" : "border-line bg-card text-fg/80 hover:text-fg"
  }`;

/**
 * A bookshelf's sort and filters behind one button, so the books come up near the top of the
 * screen. Filters in use show as small chips beside it, each with its own × to take it off.
 */
export function BookFilters({
  state,
  counts,
  shown,
  onChange,
}: {
  state: BookFilterState;
  counts: Counts;
  /** How many books the current filters leave. */
  shown: number;
  onChange: (next: Partial<BookFilterState>) => void;
}) {
  const [open, setOpen] = useState(false);
  const active: { key: string; label: React.ReactNode; clear: () => void }[] = [];
  if (state.reading) {
    const r = counts.reading.find((x) => x.value === state.reading);
    active.push({ key: "reading", label: r?.label ?? state.reading, clear: () => onChange({ reading: null }) });
  }
  if (state.stars) {
    active.push({
      key: "stars",
      label: (
        <span className="inline-flex items-center gap-0.5">
          {state.stars}
          <IconStar aria-hidden="true" className="size-3.5 fill-current!" />
        </span>
      ),
      clear: () => onChange({ stars: null }),
    });
  }
  if (state.category) active.push({ key: "category", label: state.category, clear: () => onChange({ category: null }) });
  const anyFilter = active.length > 0;

  return (
    <>
      <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        <button onClick={() => setOpen(true)} className={chip(false)} aria-haspopup="dialog">
          <IconSliders className="size-4" /> Sort and filter
          {anyFilter ? <span className="ml-0.5 grid size-5 place-items-center rounded-full bg-go text-[11px] text-on-go">{active.length}</span> : null}
        </button>
        {active.map((a) => (
          <button key={a.key} onClick={a.clear} className={chip(true)} aria-label={`Stop filtering: ${typeof a.label === "string" ? a.label : `${state.stars} stars`}`}>
            {a.label} <IconX className="size-3.5 opacity-80" />
          </button>
        ))}
        {/* The order is worth a glance, but not a control of its own on the page. */}
        {!anyFilter ? <span className="shrink-0 px-1 text-[13px] text-mute">{sortedBy(state.sort)}</span> : null}
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title="Sort and filter">
        <div className="flex flex-col gap-5">
          <Group label="Sort by">
            {BOOK_SORTS.map((o) => (
              <button key={o.value} onClick={() => onChange({ sort: o.value })} aria-pressed={state.sort === o.value} className={chip(state.sort === o.value)}>
                {o.label}
              </button>
            ))}
          </Group>
          {counts.reading.length > 0 ? (
            <Group label="Reading">
              {counts.reading.map((r) => {
                const on = state.reading === r.value;
                return (
                  <button key={r.value} onClick={() => onChange({ reading: on ? null : r.value })} aria-pressed={on} className={chip(on)}>
                    {r.label} <span className={on ? "opacity-80" : "text-mute"}>{r.n}</span>
                  </button>
                );
              })}
            </Group>
          ) : null}
          {counts.stars.length > 0 ? (
            <Group label="Your rating">
              {counts.stars.map((r) => {
                const on = state.stars === r.v;
                return (
                  <button
                    key={r.v}
                    onClick={() => onChange({ stars: on ? null : r.v })}
                    aria-pressed={on}
                    aria-label={`${r.v} star${r.v === 1 ? "" : "s"}, ${r.n} ${r.n === 1 ? "book" : "books"}`}
                    className={chip(on)}
                  >
                    <span className="inline-flex items-center gap-0.5">
                      {r.v}
                      <IconStar aria-hidden="true" className={`size-3.5 ${on ? "fill-current!" : "fill-[#e9b949]! stroke-[#c8962a]!"}`} />
                    </span>
                    <span className={on ? "opacity-80" : "text-mute"}>{r.n}</span>
                  </button>
                );
              })}
            </Group>
          ) : null}
          {counts.categories.length > 1 ? (
            <Group label="Kind of book">
              {counts.categories.map((c) => {
                const on = state.category === c.name;
                return (
                  <button key={c.name} onClick={() => onChange({ category: on ? null : c.name })} aria-pressed={on} className={chip(on)}>
                    {c.name} <span className={on ? "opacity-80" : "text-mute"}>{c.n}</span>
                  </button>
                );
              })}
            </Group>
          ) : null}
          <div className="flex gap-2">
            {anyFilter ? (
              <Button variant="ghost" className="flex-1" onClick={() => onChange({ reading: null, stars: null, category: null })}>
                Clear filters
              </Button>
            ) : null}
            <Button className="flex-1" onClick={() => setOpen(false)}>
              Show {shown === 1 ? "1 book" : `${shown} books`}
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-2">
      <p className="text-[13px] font-semibold text-mute">{label}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}
