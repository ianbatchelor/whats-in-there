"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { loadList, putAway, setPlace } from "@/lib/shopping";
import { loadKeptPlaces } from "@/lib/stock";
import { splitList, type ShoppingItem } from "@/lib/domain/shopping";
import { basketLine } from "@/lib/domain/basket";
import { guessPlace } from "@/lib/domain/haveAlready";
import { friendlyError } from "@/lib/supabase/errors";
import { Button } from "@/components/ui/Button";

/**
 * Back from the shops: what was ticked off in the shop, where each thing goes, and one button that
 * puts it all away. A thing with no place chosen goes back where the same thing was kept last time,
 * so only brand-new things need a trip to the shopping list. Shown on Home only while something is
 * in the basket.
 */
export function BasketCard({
  householdId,
  places,
  version,
  onDone,
}: {
  householdId: string;
  /** Places that still exist: a thing whose place was removed needs choosing again. */
  places: { id: string; name: string }[];
  version: number;
  onDone: (message: string) => void;
}) {
  const [bought, setBought] = useState<ShoppingItem[]>([]);
  const [kept, setKept] = useState<{ name: string; locationId: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const keptAsked = useRef(false);

  useEffect(() => {
    let live = true;
    loadList(householdId)
      .then((items) => {
        if (!live) return;
        const b = splitList(items).bought;
        setBought(b);
        // Where things were kept before is a long history that barely changes, so it's read once,
        // not again every time stock changes.
        if (b.some((i) => !i.locationId) && !keptAsked.current) {
          keptAsked.current = true;
          loadKeptPlaces()
            .then((k) => setKept(k))
            .catch(() => {
              keptAsked.current = false;
            });
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [householdId, version, reload]);

  if (bought.length === 0) return null;
  const ids = new Set(places.map((p) => p.id));
  const nameOf = new Map(places.map((p) => [p.id, p.name]));
  const plan = bought.map((i) => {
    const chosen = i.locationId && ids.has(i.locationId) ? i.locationId : null;
    return {
      item: i,
      to: chosen ?? guessPlace(i.name, kept, ids),
      guessed: !chosen,
    };
  });
  const ready = plan.filter((p) => p.to);
  const line = basketLine(bought.length, ready.length);

  async function putAll() {
    setBusy(true);
    let done = 0;
    try {
      for (const p of ready) {
        if (p.guessed) await setPlace(p.item.id, p.to);
        await putAway(p.item.id);
        done++;
      }
      const left = bought.length - done;
      onDone(`Put away ${done === 1 ? "1 thing" : `${done} things`}${left > 0 ? `. ${left === 1 ? "1 needs" : `${left} need`} a place on the shopping list` : ""}`);
    } catch (e) {
      onDone(friendlyError(e));
    } finally {
      setBusy(false);
      setReload((n) => n + 1);
    }
  }

  const shown = plan.slice(0, 4);
  return (
    <section aria-label="Shopping to put away" className="flex flex-col gap-2.5 rounded-[var(--radius-card)] bg-sage py-3 pr-4 pl-3">
      <div className="flex items-center gap-3">
        {/* The basket from the Lists page. Static export: plain img, pre-sized webp. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/lists/shopping-basket.webp" alt="" aria-hidden="true" width={192} height={192} decoding="async" className="size-11 shrink-0 object-contain" />
        <span className="min-w-0 flex-1 text-[15px] leading-snug font-semibold">{line.title}</span>
        {ready.length > 0 ? (
          <Button busy={busy} onClick={putAll} className="min-h-11 shrink-0 px-4">
            {line.button}
          </Button>
        ) : null}
      </div>
      <ul className="flex flex-col gap-1 pl-1 text-[14px] leading-snug">
        {shown.map(({ item, to }) => (
          <li key={item.id} className="flex min-w-0 items-baseline gap-1.5">
            <span className="min-w-0 truncate font-medium">{item.name}</span>
            <span className="shrink-0 text-fg/60" aria-hidden="true">
              →
            </span>
            {to ? (
              <span className="min-w-0 shrink-[2] truncate text-fg/75">
                <span className="sr-only">goes in </span>
                {nameOf.get(to)}
              </span>
            ) : (
              <span className="shrink-0 text-fg/60 italic">no place yet</span>
            )}
          </li>
        ))}
        {plan.length > shown.length ? <li className="text-fg/65">and {plan.length - shown.length} more</li> : null}
      </ul>
      {ready.length < bought.length ? (
        <Link href="/list/" className="flex min-h-10 items-center pl-1 text-[14px] font-semibold text-leaf">
          {line.choose} on the shopping list
        </Link>
      ) : (
        <Link href="/list/" className="pl-1 text-[13px] font-semibold text-leaf">
          Somewhere else? Change it on the shopping list
        </Link>
      )}
    </section>
  );
}
