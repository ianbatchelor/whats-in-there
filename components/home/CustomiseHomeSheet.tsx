"use client";

import type { LocationType } from "@/lib/household";
import { arrange, EMPTY_LAYOUT, INTERESTS, isDefault, move, setHidden, type HomeLayout, type Interest } from "@/lib/domain/homeLayout";
import { Sheet } from "@/components/ui/Sheet";
import { IconChevronDown, IconChevronUp } from "@/components/ui/icons";
import { placeType } from "./placeTypes";

/**
 * Customise Home: choose which kinds of place show on Home and in what order, and say what the app
 * is mainly for. Every change saves straight away. Hiding never removes anything.
 */
export function CustomiseHomeSheet({
  open,
  onClose,
  types,
  layout,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  /** The kinds of place this person has, in the order Home would show them without any changes. */
  types: LocationType[];
  layout: HomeLayout;
  onChange: (next: HomeLayout) => void;
}) {
  const { shown, hidden } = arrange(types, (t) => t, layout);

  function toggleInterest(i: Interest) {
    const has = layout.interests.includes(i);
    onChange({ ...layout, interests: has ? layout.interests.filter((x) => x !== i) : [...layout.interests, i] });
  }

  return (
    <Sheet open={open} onClose={onClose} title="Customise Home">
      <div className="flex max-h-[75dvh] flex-col gap-5 overflow-y-auto pb-1">
        <p className="text-sm text-mute">
          Choose what Home shows, and in what order. Hiding a kind of place only tidies your Home: nothing is deleted, search still finds everything, and
          others at home see their own Home as they like it.
        </p>

        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-1 font-display text-[15px] font-bold">What do you mainly use it for?</legend>
          <p className="-mt-1 text-[13px] text-mute">Optional. These come first on Home.</p>
          <div className="flex flex-wrap gap-1.5">
            {INTERESTS.map((i) => {
              const on = layout.interests.includes(i.value);
              return (
                <button
                  key={i.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleInterest(i.value)}
                  className={`min-h-10 rounded-full border px-3.5 text-sm font-bold ${on ? "border-fg bg-fg text-bg" : "border-line bg-card text-fg"}`}
                >
                  {i.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <section aria-labelledby="home-shown" className="flex flex-col gap-2">
          <h3 id="home-shown" className="font-display text-[15px] font-bold">
            On your Home
          </h3>
          {shown.length ? (
            <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-card">
              {shown.map((t, i) => {
                const info = placeType(t);
                return (
                  <li key={t} className="flex items-center gap-2 py-1.5 pr-1.5 pl-3.5">
                    <info.Icon className="size-5 shrink-0 text-leaf" />
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{info.plural}</span>
                    <button
                      type="button"
                      onClick={() => onChange(move(layout, shown, t, -1))}
                      disabled={i === 0}
                      aria-label={`Move ${info.plural} up`}
                      className="grid size-10 place-items-center rounded-xl text-fg transition hover:bg-sunk disabled:opacity-25"
                    >
                      <IconChevronUp className="size-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange(move(layout, shown, t, 1))}
                      disabled={i === shown.length - 1}
                      aria-label={`Move ${info.plural} down`}
                      className="grid size-10 place-items-center rounded-xl text-fg transition hover:bg-sunk disabled:opacity-25"
                    >
                      <IconChevronDown className="size-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange(setHidden(layout, t, true))}
                      className="min-h-10 rounded-xl border border-line px-3 text-[13.5px] font-semibold text-fg transition hover:bg-sunk"
                    >
                      Hide
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-mute">Everything is hidden. Show a kind of place below to bring it back.</p>
          )}
        </section>

        {hidden.length ? (
          <section aria-labelledby="home-hidden" className="flex flex-col gap-2">
            <h3 id="home-hidden" className="font-display text-[15px] font-bold">
              Hidden from Home
            </h3>
            <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-dashed border-line bg-sunk/40">
              {hidden.map((t) => {
                const info = placeType(t);
                return (
                  <li key={t} className="flex items-center gap-2 py-1.5 pr-1.5 pl-3.5">
                    <info.Icon className="size-5 shrink-0 text-mute" />
                    <span className="min-w-0 flex-1 truncate text-[15px] text-mute">{info.plural}</span>
                    <button
                      type="button"
                      onClick={() => onChange(setHidden(layout, t, false))}
                      className="min-h-10 rounded-xl bg-go px-3.5 text-[13.5px] font-semibold text-on-go"
                    >
                      Show
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {!isDefault(layout) ? (
          <button type="button" onClick={() => onChange({ ...EMPTY_LAYOUT, interests: layout.interests })} className="self-start text-sm font-bold text-go">
            Show everything in the usual order
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}
