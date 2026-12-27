"use client";

import { EmptyArt } from "@/components/ui/EmptyNote";
import { fieldPlaceType } from "@/lib/domain/itemFields";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Session } from "@supabase/supabase-js";
import { AuthGate } from "@/components/AuthGate";
import { AppShell, SectionLabel } from "@/components/AppShell";
import { PageHeader } from "@/components/common/PageHeader";
import { useHousehold } from "@/lib/hooks/useHousehold";
import { friendlyError } from "@/lib/supabase/errors";
import { searchItems } from "@/lib/stock";
import { countThings, isKeepPlace } from "@/lib/domain/places";
import type { StockItem } from "@/lib/domain/stock";
import { Notice } from "@/components/ui/Notice";
import { Toast } from "@/components/ui/Toast";
import { IconBasket, IconBook, IconChevronRight, IconGift, IconList, IconScan, IconSearch, IconX } from "@/components/ui/icons";
import { matches, searchLists, type ListHit, type ListHitKind, type ListSources } from "@/lib/domain/search";
import { loadListSources } from "@/lib/search";
import { KEYS, readLocal, writeLocal } from "@/lib/storage";
import { tookOutMessage } from "@/components/stock/useQuickTake";
import { placeType } from "@/components/home/placeTypes";
import { PlacePhoto } from "@/components/art/PlacePhoto";
import { Highlight, ItemList, ItemListSkeleton, ItemRow } from "@/components/stock/ItemRow";
import { TakeOutSheet } from "@/components/stock/TakeOutSheet";
import { useUndoToast } from "@/components/stock/useUndoToast";

function readSearches(): string[] {
  try {
    const raw = JSON.parse(readLocal(KEYS.searches) ?? "[]");
    return Array.isArray(raw) ? raw.filter((r): r is string => typeof r === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
}

export default function SearchPage() {
  return <AuthGate>{(session) => <Search session={session} />}</AuthGate>;
}

function Search({ session }: { session: Session }) {
  const { current, places, placeById, names, error, setError, version, refresh } = useHousehold(session);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StockItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<StockItem | null>(null);
  const q = query.trim();
  // The lists are loaded once, the first time a search is typed, and matched here as you type.
  const [sources, setSources] = useState<ListSources | null>(null);
  const wantLists = q.length >= 2;
  useEffect(() => {
    if (!wantLists || !current) return;
    let active = true;
    loadListSources(current.householdId, session.user.id, names).then((s) => {
      if (active) setSources(s);
    });
    return () => {
      active = false;
    };
    // Not reloaded when stock changes (`version`): lists aren't stock, and that reload ran five queries.
  }, [wantLists, current, session.user.id, names]);
  const listHits = useMemo(() => (sources ? searchLists(q, sources) : []), [sources, q]);

  useEffect(() => {
    if (!current || q.length < 2) return;
    let active = true;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        // What's in a place or box whose name matches comes up too.
        const named = (places ?? []).filter((p) => matches(q, p.name)).map((p) => p.id);
        const found = await searchItems(current.householdId, q, named);
        if (active) setResults(found);
      } catch (e) {
        if (active) setError(friendlyError(e));
      } finally {
        if (active) setBusy(false);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [current, q, version, setError, places]);

  const matchingPlaces = useMemo(() => {
    if (q.length < 2 || !places) return [];
    return places.filter((p) => matches(q, p.name, placeType(p.type).label));
  }, [places, q]);

  const { toast, clear, announce } = useUndoToast(() => {
    refresh();
  });

  const shown = q.length >= 2 ? results : null;
  const keptIn = (i: StockItem) => {
    const type = placeById.get(i.locationId)?.type;
    return !!type && isKeepPlace(type);
  };
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRecent(readSearches());
  }, []);
  /** A search is worth remembering once it led somewhere. */
  const remember = () => {
    if (q.length < 2) return;
    const next = [q, ...recent.filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(0, 6);
    setRecent(next);
    writeLocal(KEYS.searches, JSON.stringify(next));
  };

  return (
    <AppShell>
      <PageHeader title="Search" sub="Every place and every list, all at once." />
      <label className="sticky top-[max(8px,env(safe-area-inset-top))] z-20 flex min-h-13 items-center gap-3 rounded-xl border border-line bg-card px-4 shadow-[var(--shadow-lift)] focus-within:border-leaf">
        <IconSearch className="size-5 shrink-0 text-mute" />
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Try passport, Pinot or Sherlock"
          aria-label="Search everything"
          className="min-w-0 flex-1 bg-transparent text-[17px] placeholder:text-mute focus:outline-none focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {query && !busy ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="-mr-2 grid size-9 shrink-0 place-items-center rounded-full text-mute hover:bg-sunk hover:text-fg"
          >
            <IconX className="size-4" />
          </button>
        ) : null}
        {!query ? (
          <Link
            href="/add/"
            aria-label="Scan a label"
            title="Scan a label"
            className="-mr-2 grid size-10 shrink-0 place-items-center rounded-lg text-leaf hover:bg-sunk"
          >
            <IconScan className="size-5" />
          </Link>
        ) : null}
        {busy ? <span className="size-4 animate-spin rounded-full border-2 border-leaf border-r-transparent" role="status" aria-label="Searching" /> : null}
      </label>

      {error ? <Notice>{error}</Notice> : null}

      {q.length < 2 ? (
        <div className="flex flex-col gap-6">
          {recent.length > 0 ? (
            <section className="flex flex-col gap-2.5" aria-labelledby="recent-h">
              <SectionLabel id="recent-h">Recent searches</SectionLabel>
              <div className="flex flex-wrap gap-1.5">
                {recent.map((r) => (
                  <button
                    key={r}
                    onClick={() => setQuery(r)}
                    className="min-h-9 rounded-full border border-line bg-card px-3.5 text-[14px] font-medium hover:bg-sunk"
                  >
                    {r}
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <p className="text-mute">Type a name, a brand, a place or something on a list. Each result shows where it is.</p>
          )}
          {places && places.length > 0 ? (
            <section className="flex flex-col gap-2.5" aria-labelledby="browse-h">
              <SectionLabel id="browse-h">Or look in a place</SectionLabel>
              {/* Two even columns on a phone, so no place ends up alone on a line. */}
              <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
                {places
                  .filter((p) => !p.parentId)
                  .map((p) => (
                    <Link
                      key={p.id}
                      href={`/place/?id=${p.id}`}
                      className="flex min-h-9 min-w-0 items-center gap-2 rounded-[1.15rem] border border-line bg-card py-1 pr-3 pl-1 text-[14px] leading-tight font-medium hover:bg-sunk"
                    >
                      <span className="size-7 shrink-0 overflow-hidden rounded-full">
                        <PlacePhoto type={p.type} imagePath={p.imagePath} />
                      </span>
                      {/* Long names wrap inside the chip rather than being cut short. */}
                      <span className="min-w-0 break-words">{p.name}</span>
                    </Link>
                  ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-6" aria-live="polite">
          {matchingPlaces.length > 0 ? (
            <section className="flex flex-col gap-2.5" aria-labelledby="sp-h">
              <SectionLabel id="sp-h">Places</SectionLabel>
              <ul className="flex flex-col gap-2">
                {matchingPlaces.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/place/?id=${p.id}`}
                      onClick={remember}
                      className="lift flex items-center gap-3 overflow-hidden rounded-2xl border border-line bg-card pr-3 shadow-[var(--shadow-card)]"
                    >
                      <span className="h-14 w-20 shrink-0 overflow-hidden">
                        <PlacePhoto type={p.type} imagePath={p.imagePath} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-display font-bold">{p.name}</span>
                        <span className="block text-[13px] text-mute">
                          {p.parentId && placeById.get(p.parentId) ? `In ${placeById.get(p.parentId)!.name} · ` : ""}
                          {countThings(p.itemCount)}
                        </span>
                      </span>
                      <IconChevronRight className="size-4 text-mute/60" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {shown && shown.length === 0 && (matchingPlaces.length > 0 || listHits.length > 0) ? null : (
            <section className="flex flex-col gap-2.5" aria-labelledby="si-h">
              <SectionLabel id="si-h">{shown ? countThings(shown.length) : "Things"}</SectionLabel>
              {shown === null ? (
                <ItemListSkeleton rows={3} />
              ) : shown.length === 0 ? (
                <p className="flex items-center gap-3 text-mute">
                  <EmptyArt name="nothing-found" className="size-14" />
                  <span>Nothing called &ldquo;{q}&rdquo; in a place or on a list. Check the spelling, or add it.</span>
                </p>
              ) : (
                <ItemList>
                  {shown.map((item, i) => (
                    <ItemRow
                      key={item.id}
                      index={i}
                      item={item}
                      place={placeById.get(item.locationId)?.name}
                      placeType={placeById.get(item.locationId)?.type}
                      keep={keptIn(item)}
                      highlight={q}
                      addedBy={names.size > 1 ? (item.addedBy === session.user.id ? "You" : (item.addedBy && names.get(item.addedBy)) || "") : undefined}
                      onOpen={(it) => {
                        remember();
                        setOpen(it);
                      }}
                    />
                  ))}
                </ItemList>
              )}
            </section>
          )}
          {listHits.length > 0 ? (
            <section className="flex flex-col gap-2.5" aria-labelledby="sl-h">
              <SectionLabel id="sl-h">On lists</SectionLabel>
              <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
                {listHits.slice(0, 30).map((h) => (
                  <ListHitRow key={h.id} hit={h} query={q} onOpen={remember} />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}

      <TakeOutSheet
        item={open}
        placeName={open ? placeById.get(open.locationId)?.name : undefined}
        placeType={open ? fieldPlaceType(open.locationId, placeById) : undefined}
        keep={open ? keptIn(open) : false}
        householdId={current?.householdId}
        names={names}
        onUpdated={() => refresh()}
        onClose={() => setOpen(null)}
        onTaken={(before, after, amount, movementId) => {
          refresh();
          announce(tookOutMessage(before, after, amount, keptIn(before)), movementId);
        }}
        onChanged={(message, movementId) => {
          refresh();
          announce(message, movementId);
        }}
      />
      <Toast toast={toast} onDone={clear} />
    </AppShell>
  );
}

const HIT_ICON: Record<ListHitKind, (p: { className?: string }) => React.ReactNode> = {
  shopping: IconBasket,
  list: IconList,
  present: IconGift,
  book: IconBook,
};

/** One thing on a list: what it is, and which list it's on. */
function ListHitRow({ hit, query, onOpen }: { hit: ListHit; query: string; onOpen: () => void }) {
  const Icon = HIT_ICON[hit.kind];
  return (
    <li>
      <Link href={hit.href} onClick={onOpen} className="flex min-h-14 items-center gap-3 px-3 py-2 transition hover:bg-sunk/60">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sage text-forest" aria-hidden="true">
          <Icon className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[15px] font-semibold ${hit.done ? "text-mute line-through decoration-1" : ""}`}>
            <Highlight text={hit.title} match={query} />
          </span>
          <span className="block truncate text-[13px] text-mute">{hit.where}</span>
        </span>
        <IconChevronRight className="size-4 shrink-0 text-mute/60" />
      </Link>
    </li>
  );
}
