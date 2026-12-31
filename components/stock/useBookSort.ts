"use client";

import { useState } from "react";
import { isBookSort, type BookSort } from "@/lib/domain/bookSort";
import { KEYS, readLocal, writeLocal } from "@/lib/storage";

function saved(): Record<string, BookSort> {
  try {
    return (JSON.parse(readLocal(KEYS.bookSort) ?? "{}") as Record<string, BookSort>) ?? {};
  } catch {
    return {};
  }
}

/** How a bookshelf is ordered, remembered on this device for each shelf. Starts as "kind of book". */
export function useBookSort(placeId: string | null): [BookSort, (v: BookSort) => void] {
  const [chosen, setChosen] = useState<{ id: string; sort: BookSort } | null>(null);
  const stored = placeId ? saved()[placeId] : undefined;
  const sort = chosen && chosen.id === placeId ? chosen.sort : isBookSort(stored) ? stored : "kind";
  const set = (v: BookSort) => {
    if (!placeId) return;
    setChosen({ id: placeId, sort: v });
    const all = saved();
    all[placeId] = v;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 100))) delete all[k];
    writeLocal(KEYS.bookSort, JSON.stringify(all));
  };
  return [sort, set];
}
