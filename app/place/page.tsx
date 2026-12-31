"use client";

import { READING, type ReadingStatus } from "@/lib/domain/itemDetails";
import { BOOK_SORTS, isBookSort, letterSections, sortBooks } from "@/lib/domain/bookSort";
import { useBookSort } from "@/components/stock/useBookSort";
import { NotifyBell } from "@/components/notify/NotifyBell";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthGate } from "@/components/AuthGate";
import { supabase } from "@/lib/supabase/client";
import { coalesce } from "@/lib/coalesce";
import { friendlyError } from "@/lib/supabase/errors";
import { useQueryParam } from "@/lib/hooks/useQueryParam";
import { loadMembers, loadPlace, loadPlaces, type LocationType, type Member, type Place as PlaceRow } from "@/lib/household";
import { livesIn, loadNames, loadPlacePeople, loadSharedWithMe, type PlacePerson } from "@/lib/sharedPlaces";
import { usersLine } from "@/lib/domain/sharedPlaces";
import { WhoUsesSheet } from "@/components/place/WhoUsesSheet";
import type { StockItem } from "@/lib/domain/stock";
import { loadItems, loadPeeks, loadPlaceLastActivity } from "@/lib/stock";
import { boxesIn, countThings, isKeepPlace, isUseUpPlace } from "@/lib/domain/places";
import { itemStatus, needsAttention } from "@/lib/domain/status";
import { AppShell, SectionLabel } from "@/components/AppShell";
import { Screen, Splash } from "@/components/ui/Screen";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Tip } from "@/components/ui/Tip";
import { Toast } from "@/components/ui/Toast";
import { IconChevronDown, IconChevronLeft, IconChevronRight, IconGrid, IconList, IconLock, IconMore, IconPencil, IconPeople, IconPlus, IconSearch, IconStack, IconStar, IconSticker } from "@/components/ui/icons";
import { PlacePhoto } from "@/components/art/PlacePhoto";
import { BoxCover } from "@/components/place/BoxCover";
import { pickPeeks, toPeek, type Peek } from "@/lib/domain/boxLook";
import { timeAgo } from "@/lib/domain/dates";
import { placeType } from "@/components/home/placeTypes";
import { ItemList, ItemListSkeleton, ItemRow } from "@/components/stock/ItemRow";
import { ItemGrid } from "@/components/stock/ItemGrid";
import { tookOutMessage } from "@/components/stock/useQuickTake";
import { WineSummary } from "@/components/place/WineSummary";
import { drinkSoon, sortRack, type WineColour } from "@/lib/domain/wine";
import { usePlaceView } from "@/components/stock/usePlaceView";
import { useUndoToast } from "@/components/stock/useUndoToast";
import { useQuickTake } from "@/components/stock/useQuickTake";
import { placePhotoDrawn, takeArrival } from "@/lib/viewTransition";
import { EmptyArt } from "@/components/ui/EmptyNote";
import { AddItemSheet } from "@/components/stock/AddItemSheet";
import { StarterThings } from "@/components/place/StarterThings";
import { QuickSheet } from "@/components/place/QuickSheet";
import { KindHint } from "@/components/place/KindHint";
import { AddManySheet } from "@/components/stock/AddManySheet";
import { categoryLabel, groupByCategory, looksLikeBooks } from "@/lib/domain/manyItems";
import { TakeOutSheet } from "@/components/stock/TakeOutSheet";
import { EditPlaceSheet } from "@/components/stock/EditPlaceSheet";
import { StickerSheet } from "@/components/stickers/StickerSheet";
import { Sheet } from "@/components/ui/Sheet";
import { useCollapsingHeader } from "@/components/common/useCollapsingHeader";
import { AddPlaceTile, PlaceCard } from "@/components/home/PlaceCard";
import { AddPlaceSheet } from "@/components/home/AddPlaceSheet";
import { canChangeOwner, ownerLabel } from "@/lib/domain/placeOwner";

type PlaceInfo = { id: string; name: string; type: LocationType; householdId: string; imagePath?: string | null; parentId?: string | null; ownerId?: string | null; onlyOwner?: boolean };

export default function PlacePage() {
  return <AuthGate>{(session) => <Place me={session.user.id} />}</AuthGate>;
}

function Place({ me }: { me: string }) {
  const id = useQueryParam("id");
  // Arrived from the place's sticker or QR label: start with the quick choices.
  const fromSticker = useQueryParam("quick") === "1";
  const [quick, setQuick] = useState(false);
  const router = useRouter();
  const [place, setPlace] = useState<PlaceInfo | null>(null);
  const [items, setItems] = useState<StockItem[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [adding, setAdding] = useState(false);
  const [many, setMany] = useState(false);
  const [editing, setEditing] = useState<false | "edit" | "remove">(false);
  const [sticker, setSticker] = useState(false);
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState<StockItem | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  /** On a bookshelf: show only books being read, finished or not read yet. */
  const [reading, setReading] = useState<ReadingStatus | null>(null);
  const [stars, setStars] = useState<number | null>(null);
  /** In a wine rack: show one colour only. "none" is bottles with no colour set. */
  const [colour, setColour] = useState<WineColour | "none" | null>(null);
  const [last, setLast] = useState<{ actor: string | null; at: string } | null>(null);
  /** Every place in the household, for the boxes inside this one and the place this one is in. */
  const [family, setFamily] = useState<PlaceRow[] | null>(null);
  const [addingBox, setAddingBox] = useState(false);
  /** A few things from each box inside this place, for their covers. */
  const [peeks, setPeeks] = useState<Map<string, Peek[]> | null>(null);
  /** True when you were let into this place and don't live in its household. */
  const [guest, setGuest] = useState(false);
  /** Everyone in the household, for ticking family in. */
  const [members, setMembers] = useState<Member[]>([]);
  /** People let into this place (or the place this box is in). */
  const [people, setPeople] = useState<PlacePerson[]>([]);
  /** The household's name, for guests (they can't read the household itself). */
  const [sharedBy, setSharedBy] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  // Pictures first on a bookshelf, or wherever most things have a photo.
  const pictures = place?.type === "bookshelf" || (!!items && items.length > 0 && items.filter((i) => i.imagePath).length * 2 >= items.length);
  const [view, setView] = usePlaceView(place?.id ?? null, pictures);
  // Books can be put in author or title order as well as the bookshop's sections (a shelf inside the bookshelf counts).
  const bookPlace =
    place?.type === "bookshelf" ||
    ((place?.type === "box" || place?.type === "other") && family?.find((p) => p.id === place?.parentId)?.type === "bookshelf");
  const [chosenSort, setBookSort] = useBookSort(place?.id ?? null);
  const bookSort = bookPlace ? chosenSort : "kind";
  const { header: heroHeader, bar: heroBar, big: heroBig, small: heroSmall, shade: heroShade } = useCollapsingHeader(place !== null);

  const refresh = useCallback(async (locationId: string, householdId?: string) => {
    try {
      const [list, latest, all] = await Promise.all([
        loadItems(locationId),
        loadPlaceLastActivity(locationId).catch(() => null),
        householdId ? loadPlaces(householdId).catch(() => null) : Promise.resolve(null),
      ]);
      setItems(list);
      setLast(latest);
      if (all) setFamily(all);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    if (id === undefined) return;
    if (!id) {
      router.replace("/");
      return;
    }
    let active = true;
    (async () => {
      try {
        const p = await loadPlace(id);
        if (!active) return;
        if (!p) return setMissing(true);
        setPlace(p);
        const shareRoot = p.parentId ?? p.id;
        const [all, home, ppl] = await Promise.all([
          loadMembers(p.householdId),
          livesIn(p.householdId).catch(() => true),
          loadPlacePeople(shareRoot).catch(() => [] as PlacePerson[]),
          refresh(p.id, p.householdId),
        ]);
        if (!active) return;
        setMembers(all);
        setGuest(!home);
        setPeople(ppl);
        const known = new Map(all.map((m) => [m.userId, m.displayName]));
        for (const x of ppl) known.set(x.userId, x.name);
        setNames(known);
        if (!home) {
          const shared = await loadSharedWithMe().catch(() => []);
          if (active) setSharedBy(shared.find((s) => s.id === shareRoot)?.household ?? null);
        }
      } catch (e) {
        if (active) setError(friendlyError(e));
      }
    })();
    return () => {
      active = false;
    };
  }, [id, router, refresh]);

  useEffect(() => {
    if (!place || !fromSticker) return;
    setQuick(true); // eslint-disable-line react-hooks/set-state-in-effect
    // Back or a reload shouldn't open it again.
    window.history.replaceState(window.history.state, "", `/place/?id=${place.id}`);
  }, [place, fromSticker]);

  // Someone else in the household adds or takes something out: refresh this list.
  useEffect(() => {
    if (!place) return;
    // Bursts of changes (a whole shelf added at once) reload once.
    const reloadItems = coalesce(() => refresh(place.id));
    const reloadFamily = coalesce(() =>
      loadPlaces(place.householdId)
        .then(setFamily)
        .catch(() => {}),
    );
    const channel = supabase()
      .channel(`place:${place.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "stock_items", filter: `location_id=eq.${place.id}` }, reloadItems)
      .on("postgres_changes", { event: "*", schema: "public", table: "storage_locations", filter: `household_id=eq.${place.householdId}` }, reloadFamily)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "storage_locations", filter: `id=eq.${place.id}` }, async () => {
        const p = await loadPlace(place.id).catch(() => null);
        if (p) setPlace(p);
        else setMissing(true);
      })
      .subscribe();
    return () => {
      reloadItems.cancel();
      reloadFamily.cancel();
      supabase().removeChannel(channel);
    };
  }, [place?.id, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const categories = useMemo(() => {
    const set = new Set((items ?? []).map((i) => categoryLabel(i.category)).filter((c): c is string => !!c));
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [items]);

  const shown = useMemo(() => {
    if (!items) return null;
    const q = filter.trim().toLowerCase();
    const list = place?.type === "wine" ? sortRack(items, new Date().getFullYear()) : items;
    const matching = list.filter(
      (i) =>
        (!category || categoryLabel(i.category) === category) &&
        (!colour || (i.wineColour ?? "none") === colour) &&
        (!reading || i.details?.reading === reading) &&
        (!stars || i.details?.rating === stars) &&
        (!q || [i.productName, i.brand, i.category, i.notes, i.grape, i.region, i.vintage ? String(i.vintage) : null].some((v) => v?.toLowerCase().includes(q))),
    );
    return bookSort === "kind" ? matching : sortBooks(matching, bookSort);
  }, [items, filter, category, colour, reading, stars, place?.type, bookSort]);

  // Shelves, rails and boxes read best in sections (Fiction, Coats…) in A to Z order; food stays
  // in use-first order. Sections show only when nothing is being searched or filtered.
  const sections = useMemo(() => {
    // Author or title order on a big shelf gets A, B, C… headings, even while filtering.
    if (bookSort === "author" || bookSort === "title") return shown && shown.length > 40 ? letterSections(shown, bookSort) : null;
    if (bookSort === "newest") return null;
    if (!place || !items || isUseUpPlace(place.type) || filter.trim() || category || reading || stars) return null;
    const cats = items.map((i) => categoryLabel(i.category) ?? "").filter(Boolean);
    const kinds = new Set(cats).size;
    // Headings only pay for themselves once each has a few things under it; a small shelf stays one grid.
    if (kinds < 2 || (items.length <= 20 && items.length / kinds < 3)) return null;
    return groupByCategory(items, (i) => ({ name: i.productName, detail: i.brand ?? "", category: categoryLabel(i.category) ?? "Other" }), looksLikeBooks(cats));
  }, [place, items, shown, bookSort, filter, category, reading, stars]);

  // Covers for the boxes inside this place: one query for a few things from each. Reloaded when a
  // box is added, renamed or gets more things (its count changes).
  const boxKey =
    place && family && !place.parentId
      ? boxesIn(family, place.id)
          .map((b) => `${b.id}:${b.itemCount}`)
          .join(",")
      : "";
  useEffect(() => {
    if (!boxKey) {
      setPeeks(null); // eslint-disable-line react-hooks/set-state-in-effect
      return;
    }
    let live = true;
    loadPeeks(boxKey.split(",").map((k) => k.split(":")[0]!))
      .then((m) => live && setPeeks(m))
      .catch(() => live && setPeeks(new Map()));
    return () => {
      live = false;
    };
  }, [boxKey]);

  // "Added by" is only worth a column once someone else has added something here, and you are "you".
  const othersAdded = !!items?.some((i) => i.addedBy && i.addedBy !== me);
  const addedBy = (item: StockItem) =>
    othersAdded ? (item.addedBy === me ? "You" : (item.addedBy && names.get(item.addedBy)) || "") : undefined;
  // Guests don't see the household's member list, so names for "added by" come from the things themselves.
  const unknownAdders = guest && items ? [...new Set(items.map((i) => i.addedBy).filter((a): a is string => !!a && !names.has(a)))].join(",") : "";
  useEffect(() => {
    if (!unknownAdders) return;
    let live = true;
    loadNames(unknownAdders.split(","))
      .then((found) => live && found.size > 0 && setNames((n) => new Map([...n, ...found])))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [unknownAdders]);

  const reloadPeople = useCallback(() => {
    if (!place) return;
    loadPlacePeople(place.parentId ?? place.id)
      .then(setPeople)
      .catch(() => {});
  }, [place]);

  const { toast, clear, announce } = useUndoToast(() => {
    if (place) refresh(place.id);
  });

  const { taking, takeOne, leaving } = useQuickTake(announce, () => {
    if (place) refresh(place.id);
  });

  // Opened from a card: the card's photo has already grown into the header, so no second opening animation.
  const [fromCard] = useState(takeArrival);
  useEffect(() => {
    if (place) placePhotoDrawn();
  }, [place]);

  if (missing) {
    return (
      <Screen className="justify-center">
        <h1 className="font-serif text-[2.1rem] leading-[1.05] font-semibold tracking-[-0.015em] text-forest">This place isn&apos;t available</h1>
        <p className="text-mute">It may have been removed, or it belongs to a household you&apos;re not in.</p>
        <Link href="/" className="font-bold text-go">
          Go to your places
        </Link>
      </Screen>
    );
  }
  if (error && !place) {
    return (
      <Screen className="justify-center">
        <Notice>{error}</Notice>
        <Button variant="ghost" onClick={() => window.location.reload()}>
          Try again
        </Button>
      </Screen>
    );
  }
  if (!place) return <Splash />;

  const info = placeType(place.type);
  const keep = isKeepPlace(place.type);
  const parent = place.parentId ? (family?.find((p) => p.id === place.parentId) ?? null) : null;
  // One level only: a box doesn't hold boxes.
  const boxes = family && !place.parentId ? boxesIn(family, place.id) : [];
  const canHoldBoxes = !place.parentId;
  // On shelves and rails, one photo of the lot is the quickest start.
  const shelfFirst = place.type === "bookshelf" || place.type === "wardrobe";
  const grid = keep && view === "grid";
  const lentHere = (items ?? []).filter((i) => i.lentTo).length;
  const count = items?.length ?? 0;
  const filtering = filter.trim() !== "" || category !== null || colour !== null || reading !== null || stars !== null;
  const readingCounts = READING.map((r) => ({ ...r, n: (items ?? []).filter((i) => i.details?.reading === r.value).length })).filter((r) => r.n > 0);
  // Star ratings people have given, best first, so a big shelf can show "just my 5-star books".
  const starCounts = [5, 4, 3, 2, 1].map((v) => ({ v, n: (items ?? []).filter((i) => i.details?.rating === v).length })).filter((r) => r.n > 0);
  const isWineRack = place.type === "wine";
  // A plain box or shelf takes its details from the place it's in: a shelf in the bookshelf holds books.
  const fieldType = parent && (place.type === "box" || place.type === "other") ? parent.type : place.type;
  const year = new Date().getFullYear();
  const bottleCount = (items ?? []).reduce((n, i) => n + i.quantity, 0);
  const toDrink = isWineRack ? (items ?? []).filter((i) => drinkSoon(i, year)).length : 0;
  const due = (items ?? []).filter((i) => needsAttention(i));
  const lateHere = due.filter((i) => itemStatus(i)?.tone === "late").length;
  const soonHere = due.length - lateHere;
  const boxed = boxes.reduce((n, b) => n + b.itemCount, 0);
  const whose = guest
    ? null
    : ownerLabel(
        place.parentId ? parent?.ownerId : place.ownerId,
        me,
        new Map(members.map((m) => [m.userId, m.displayName])),
        place.parentId ? parent?.onlyOwner : place.onlyOwner,
      );
  const facts = [
    whose,
    // "Kitchen fridge · Fridge" says it twice, and "Something else" says nothing, so the kind is left out then.
    parent ? `In ${parent.name}` : place.type === "other" || place.name.toLowerCase().includes(info.label.toLowerCase()) ? null : info.label,
    // The same total as on Home, so a shed with things in boxes doesn't look emptier from inside.
    items
      ? isWineRack
        ? `${bottleCount} ${bottleCount === 1 ? "bottle" : "bottles"}`
        : boxed > 0
          ? `${countThings(count + boxed)}, ${boxed} in boxes`
          : countThings(count)
      : null,
    isWineRack ? (toDrink > 0 ? `${toDrink} to drink this year` : null) : lateHere > 0 ? `${lateHere} past ${lateHere === 1 ? "its date" : "a date"}` : null,
    isWineRack ? null : soonHere > 0 ? `${soonHere} to use soon` : null,
    lentHere > 0 ? `${lentHere} lent out` : null,
  ].filter(Boolean);
  // "updated…" is the first thing to go when the line would be cut off on a phone.
  const updated = last ? `updated ${timeAgo(last.at)}` : null;
  const summary = [...facts, ...(updated && facts.join(" · ").length + updated.length < 42 ? [updated] : [])].join(" · ");
  // One-tap adds while a place is new: shown in the empty state, and under a short list until it fills up.
  const starters = (
    <StarterThings
      placeId={place.id}
      type={place.type}
      have={(items ?? []).map((i) => i.productName)}
      label={items && items.length === 0 ? "Tap the things you have" : "Quick add"}
      onAdded={(item, movementId) => {
        refresh(place.id);
        announce(`Added ${item.productName}`, movementId);
      }}
      onError={setError}
    />
  );
  const catCount = (c: string) => (items ?? []).filter((i) => categoryLabel(i.category) === c).length;

  return (
    <AppShell wide>
      <div
        ref={heroHeader}
        style={{ viewTransitionName: "place-photo" }}
        className={`${fromCard ? "" : "reveal"} relative z-20 -mx-4 -mt-[max(16px,env(safe-area-inset-top))] overflow-hidden max-sm:sticky max-sm:top-0 max-sm:rounded-b-[22px] max-sm:shadow-[0_10px_24px_-18px_rgba(0,0,0,0.5)] sm:mx-0 sm:mt-0 sm:rounded-[24px]`}
      >
        {/* Shorter once there are things in it, so more of them fit on the first screen. */}
        <div className={`photo-dim ${items && items.length > 0 ? "h-44 sm:h-56 lg:h-64" : "h-56 sm:h-64 lg:h-72"}`}>
          {place.parentId ? (
            <BoxCover
              id={place.id}
              type={place.type}
              imagePath={place.imagePath}
              peeks={items ? pickPeeks(items.map(toPeek)) : null}
              total={items?.length ?? 0}
              wide
              eager
              className={fromCard ? "" : "reveal-img"}
            />
          ) : (
            <PlacePhoto type={place.type} imagePath={place.imagePath} variant="wide" eager className={fromCard ? "" : "reveal-img"} />
          )}
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/0 to-black/70" aria-hidden="true" />
        {/* Darkens the photo as the header shrinks, so the small title stays readable. */}
        <div ref={heroShade} className="pointer-events-none absolute inset-0 bg-black/45 opacity-0" aria-hidden="true" />
        <div
          ref={heroBar}
          className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 px-4 pt-[max(12px,env(safe-area-inset-top))] will-change-transform sm:p-4"
        >
          <Link
            href={parent ? `/place/?id=${parent.id}` : "/"}
            aria-label={parent ? `Back to ${parent.name}` : "Back to My Places"}
            className="grid size-11 place-items-center rounded-full bg-[#fffdf8]/92 text-[#17242a] shadow-[var(--shadow-card)] backdrop-blur transition hover:bg-[#fffdf8] dark:bg-[#0e1814]/55 dark:text-[#eef0ea] dark:ring-1 dark:ring-white/15 dark:hover:bg-[#0e1814]/75"
          >
            <IconChevronLeft className="size-5" />
          </Link>
          <span ref={heroSmall} aria-hidden="true" className="min-w-0 flex-1 truncate font-serif text-[18px] font-semibold text-[#fffdf8] opacity-0 sm:hidden">
            {place.name}
          </span>
          <div className="flex shrink-0 gap-2">
            {place.parentId ? null : <NotifyBell kind="place" id={place.id} tone="onPhoto" />}
            {/* One labelled menu instead of a row of unlabelled icons: what each does is written out. */}
            <button
              hidden={guest}
              onClick={() => setMenu(true)}
              aria-label={`More for ${place.name}`}
              aria-haspopup="dialog"
              className="grid size-11 place-items-center rounded-full bg-[#fffdf8]/92 text-[#17242a] shadow-[var(--shadow-card)] backdrop-blur transition hover:bg-[#fffdf8] dark:bg-[#0e1814]/55 dark:text-[#eef0ea] dark:ring-1 dark:ring-white/15 dark:hover:bg-[#0e1814]/75"
            >
              <IconMore className="size-5" />
            </button>
          </div>
        </div>
        <div ref={heroBig} className="absolute inset-x-5 bottom-4 text-[#fffdf8] sm:inset-x-7 sm:bottom-6">
          <h1
            className={`line-clamp-2 pb-0.5 font-serif leading-[1.1] text-balance ${place.name.length > 18 ? "text-[1.75rem]" : "text-[2.1rem]"} font-semibold tracking-[-0.015em] [text-shadow:0_2px_12px_rgba(0,0,0,0.3)] sm:text-[2.6rem]`}
          >
            {place.name}
          </h1>
          <p className="truncate text-[14px] text-[#fffdf8]/90">{summary}</p>
        </div>
      </div>

      {error ? <Notice>{error}</Notice> : null}

      {guest ? (
        <button
          onClick={() => setSharing(true)}
          className="flex min-h-12 items-center gap-3 rounded-2xl border border-line bg-card px-4 py-2.5 text-left text-[14.5px] transition hover:bg-sunk/50"
        >
          <IconLock className="size-5 shrink-0 text-leaf" />
          <span className="min-w-0 flex-1">
            <span className="font-semibold">Shared with you{sharedBy ? ` from ${sharedBy}` : ""}.</span>{" "}
            <span className="text-mute">You see {parent ? parent.name : "this place"} only.</span>
          </span>
          <IconChevronRight className="size-4 shrink-0 text-mute/70" />
        </button>
      ) : usersLine(people.map((p) => p.name)) ? (
        <button
          onClick={() => setSharing(true)}
          className="flex min-h-12 items-center gap-3 rounded-2xl border border-line bg-card px-4 py-2.5 text-left text-[14.5px] transition hover:bg-sunk/50"
        >
          <IconPeople className="size-5 shrink-0 text-leaf" />
          <span className="min-w-0 flex-1 truncate font-semibold">{usersLine(people.map((p) => p.name))}</span>
          <IconChevronRight className="size-4 shrink-0 text-mute/70" />
        </button>
      ) : null}

      {guest ? null : <KindHint key={place.id} place={place} onSwitched={(type) => setPlace({ ...place, type })} />}

      {items && (items.length > 0 || boxes.length > 0) ? (
        // On phones the search and Add row stays just under the shrunken header, so Add is always in reach.
        <div className="flex flex-col gap-3 max-sm:sticky max-sm:top-[calc(max(12px,env(safe-area-inset-top))+56px)] max-sm:z-10 max-sm:-mx-4 max-sm:bg-bg/95 max-sm:px-4 max-sm:py-2 max-sm:backdrop-blur">
          <div className="flex gap-2">
            <label className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl border border-line bg-card px-4 focus-within:border-leaf">
              <IconSearch className="size-5 shrink-0 text-mute" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search in here"
                aria-label={`Search ${place.name}`}
                className="min-w-0 flex-1 bg-transparent text-base placeholder:text-mute focus:outline-none focus-visible:outline-none"
              />
            </label>
            {keep ? (
              <button
                onClick={() => setView(grid ? "list" : "grid")}
                aria-label={grid ? "Show as a list" : "Show as pictures"}
                title={grid ? "Show as a list" : "Show as pictures"}
                className="grid size-12 shrink-0 place-items-center rounded-xl border border-line bg-card text-fg transition hover:bg-sunk active:scale-95"
              >
                {grid ? <IconList className="size-5" /> : <IconGrid className="size-5" />}
              </button>
            ) : null}
            <Button className="min-h-12 shrink-0 px-4" onClick={() => setAdding(true)}>
              <IconPlus /> Add<span className="sr-only"> something here</span>
            </Button>
          </div>
          {isWineRack ? <WineSummary items={items} colour={colour} onColour={setColour} /> : null}
          {bookPlace && (items?.length ?? 0) > 0 ? (
            <div className="flex min-h-11 items-center justify-between gap-3">
              {fieldType === "bookshelf" && !guest ? (
                <Link href="/book-clubs/" className="flex min-h-11 min-w-0 items-center gap-1.5 text-[14px] font-semibold text-leaf">
                  <IconPeople className="size-[18px] shrink-0" /> <span className="truncate">Share with a Book Club</span> <IconChevronRight className="size-4 shrink-0" />
                </Link>
              ) : (
                <span />
              )}
              {/* A native picker: on a phone it opens the system's own list. */}
              <label className="relative flex min-h-11 shrink-0 items-center gap-1 text-[14px] font-semibold text-fg">
                <span className="text-mute">Sort</span>
                <span>{BOOK_SORTS.find((o) => o.value === bookSort)!.label}</span>
                <IconChevronDown className="size-4 text-mute" />
                <select
                  value={bookSort}
                  onChange={(e) => isBookSort(e.target.value) && setBookSort(e.target.value)}
                  aria-label="Sort books by"
                  className="absolute inset-0 cursor-pointer opacity-0"
                >
                  {BOOK_SORTS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
          {/* Reading and kind of book (or coat, or box) share one row of chips, so the things come up sooner. */}
          {readingCounts.length > 0 || (categories.length > 1 && !isWineRack) ? (
            <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter">
              {/* "All" first, as on Home, so the chosen chip isn't the one cut off at the edge. */}
              <button
                onClick={() => {
                  setReading(null);
                  setStars(null);
                  setCategory(null);
                }}
                aria-pressed={!reading && !stars && !category}
                className={`min-h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-semibold transition ${
                  !reading && !stars && !category ? "border-go bg-go text-on-go" : "border-line bg-card text-fg/80 hover:text-fg"
                }`}
              >
                All <span className={!reading && !stars && !category ? "opacity-80" : "text-mute"}>{count}</span>
              </button>
              {readingCounts.map((r) => {
                const on = reading === r.value;
                return (
                  <button
                    key={r.value}
                    onClick={() => setReading(on ? null : r.value)}
                    aria-pressed={on}
                    className={`min-h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-semibold transition ${
                      on ? "border-go bg-go text-on-go" : "border-line bg-card text-fg/80 hover:text-fg"
                    }`}
                  >
                    {r.label} <span className={on ? "opacity-80" : "text-mute"}>{r.n}</span>
                  </button>
                );
              })}
              {readingCounts.length > 0 && categories.length > 1 && !isWineRack ? <span className="mx-1 h-6 w-px shrink-0 bg-line" aria-hidden="true" /> : null}
              {categories.length > 1 && !isWineRack ? (
                <>
                  {categories.map((c) => {
                    const on = category === c;
                    return (
                      <button
                        key={c}
                        onClick={() => setCategory(on ? null : c)}
                        aria-pressed={on}
                        className={`min-h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-semibold transition ${
                          on ? "border-go bg-go text-on-go" : "border-line bg-card text-fg/80 hover:text-fg"
                        }`}
                      >
                        {c} <span className={on ? "opacity-80" : "text-mute"}>{catCount(c)}</span>
                      </button>
                    );
                  })}
                </>
              ) : null}
            </div>
          ) : null}
          {/* Star ratings get their own row, best first, so "just my 5-star books" is one tap on a big shelf. */}
          {starCounts.length > 0 ? (
            <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter by rating">
              <span className="mr-0.5 shrink-0 text-[13px] font-semibold text-mute">Rating</span>
              {starCounts.map((r) => {
                const on = stars === r.v;
                return (
                  <button
                    key={r.v}
                    onClick={() => setStars(on ? null : r.v)}
                    aria-pressed={on}
                    aria-label={`${r.v} star${r.v === 1 ? "" : "s"}, ${r.n} ${r.n === 1 ? "book" : "books"}`}
                    className={`inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border px-3.5 text-[13px] font-semibold transition ${
                      on ? "border-go bg-go text-on-go" : "border-line bg-card text-fg/80 hover:text-fg"
                    }`}
                  >
                    <span className="inline-flex items-center gap-0.5">
                      {r.v}
                      <IconStar aria-hidden="true" className={`size-3.5 ${on ? "fill-current!" : "fill-[#e9b949]! stroke-[#c8962a]!"}`} />
                    </span>
                    <span className={on ? "opacity-80" : "text-mute"}>{r.n}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {boxes.length > 0 ? (
        <section aria-labelledby="boxes-h" className="flex flex-col gap-2.5">
          <SectionLabel id="boxes-h">
            Inside {place.name} <span className="font-semibold text-mute">· {boxes.length}</span>
          </SectionLabel>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
            {boxes.map((b, i) => (
              <PlaceCard
                key={b.id}
                place={b}
                index={i}
                cover={<BoxCover id={b.id} type={b.type} imagePath={b.imagePath} peeks={peeks ? (peeks.get(b.id) ?? []) : null} total={b.itemCount} />}
              />
            ))}
            {guest ? null : <AddPlaceTile onClick={() => setAddingBox(true)} label="Add a box or shelf" />}
          </ul>
        </section>
      ) : null}

      {shown === null ? (
        <ItemListSkeleton rows={4} />
      ) : items!.length === 0 && boxes.length > 0 ? null : items!.length === 0 ? (
        <div className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-line bg-card p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-lg font-bold">Empty for now</h2>
              <p className="mt-0.5 text-[14.5px] text-mute">
                {shelfFirst
                  ? `One photo of the ${place.type === "wardrobe" ? "rail" : "shelf"} lists everything on it.`
                  : `The quickest start: one photo of a ${place.type === "freezer" ? "drawer or shelf" : "shelf"} lists everything on it. Or tap the things below that you have.`}
              </p>
            </div>
            <EmptyArt name="empty-place" className="-mt-1 size-20" />
          </div>
          {/* One clear next step, the fastest way to fill a place; the other ways in are quieter links. */}
          <Button onClick={() => setMany(true)} className="self-start">
            <IconStack /> {place.type === "wardrobe" ? "Snap the rail" : place.type === "freezer" ? "Snap a drawer" : "Snap the shelf"}
          </Button>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[14.5px] font-semibold text-leaf">
            <button onClick={() => setAdding(true)} className="min-h-10">
              Add one thing
            </button>
            {canHoldBoxes && !guest ? (
              <button onClick={() => setAddingBox(true)} className="min-h-10">
                Add a box or shelf inside
              </button>
            ) : null}
          </div>
          {guest ? null : <div className="border-t border-line pt-4">{starters}</div>}
        </div>
      ) : shown.length === 0 ? (
        <p className="flex items-center gap-3 text-mute">
          <EmptyArt name="nothing-found" className="size-14" />
          <span>
            Nothing matches{filter.trim() ? <> &ldquo;{filter.trim()}&rdquo;</> : null}
            {category ? ` in ${category}` : ""}
            {reading ? ` marked ${READING.find((r) => r.value === reading)!.label.toLowerCase()}` : ""}
            {stars ? ` rated ${stars} star${stars === 1 ? "" : "s"}` : ""}
            {colour ? ` in ${colour === "none" ? "bottles with no colour" : colour === "rose" ? "rosé" : colour}` : ""}.
          </span>
        </p>
      ) : sections ? (
        sections.map((sec, n) => (
          <section key={sec.category} aria-labelledby={`sec-${n}`} className="flex flex-col gap-2.5">
            <SectionLabel id={`sec-${n}`}>
              {sec.category} <span className="font-semibold text-mute">· {sec.items.length}</span>
            </SectionLabel>
            {grid ? (
              <ItemGrid items={sec.items} placeType={place.type} onOpen={setOpen} />
            ) : (
              <ItemList>
                {sec.items.map((item, i) => (
                  <ItemRow
                    key={item.id}
                    index={i}
                    item={item}
                    keep={keep}
                    placeType={place.type}
                    addedBy={addedBy(item)}
                    onOpen={setOpen}
                    onTakeOne={takeOne}
                    taking={taking === item.id}
                    leaving={leaving === item.id}
                  />
                ))}
              </ItemList>
            )}
          </section>
        ))
      ) : (
        <section aria-labelledby="items-h" className="flex flex-col gap-2.5">
          {guest || filtering ? null : (
            <Tip id="place-minus" once>
              Tap <b>&minus;</b> to take one out. Tap a thing to move it, lend it or change it.
            </Tip>
          )}
          <SectionLabel id="items-h">
            {filtering
              ? countThings(shown.length)
              : boxes.length > 0
                ? "Not in a box"
                : isWineRack
                  ? "Drink these first"
                  : ["freezer", "fridge", "pantry"].includes(place.type)
                  ? "Use first"
                  : "In here"}
          </SectionLabel>
          {grid ? (
            <ItemGrid items={shown} placeType={place.type} onOpen={setOpen} highlight={filter} />
          ) : (
            <ItemList>
              {shown.map((item, i) => (
                <ItemRow
                  key={item.id}
                  index={i}
                  item={item}
                  keep={keep}
                  placeType={place.type}
                  highlight={filter}
                  addedBy={addedBy(item)}
                  onOpen={setOpen}
                  onTakeOne={takeOne}
                  taking={taking === item.id}
                  leaving={leaving === item.id}
                />
              ))}
            </ItemList>
          )}
        </section>
      )}

      {items && items.length > 0 && items.length < 3 && !filtering && boxes.length === 0 && !guest ? starters : null}

      {/* Changing or removing the place, at the end of its page where people look for it. */}
      {items && guest ? (
        <div className="mt-2 flex justify-center border-t border-line pt-4 text-[15px] font-semibold">
          <button onClick={() => setSharing(true)} className="min-h-11 text-leaf">
            Who else uses this?
          </button>
        </div>
      ) : items ? (
        // Edit and share sit at the end of the page where people look for them; removing is in the ··· menu,
        // away from the + button.
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 border-t border-line pt-4 text-[15px] font-semibold">
          {place.parentId ? null : (
            <button onClick={() => setSharing(true)} className="flex min-h-11 items-center gap-1.5 text-leaf">
              <IconPeople className="size-4" /> Who else uses this?
            </button>
          )}
          <button onClick={() => setEditing("edit")} className="flex min-h-11 items-center gap-1.5 text-leaf">
            <IconPencil className="size-4" /> Edit {place.parentId ? "this box" : "this place"}
          </button>
        </div>
      ) : null}

      <AddItemSheet
        open={adding}
        onClose={() => setAdding(false)}
        place={place}
        onAdded={(item, movementId) => {
          refresh(place.id);
          announce(isWineRack ? `Added ${item.quantity === 1 ? "a bottle" : `${item.quantity} bottles`} of ${item.productName}` : `Added ${item.productName}`, movementId);
        }}
        onMany={() => setMany(true)}
        fieldType={fieldType}
      />
      {many ? (
        <AddManySheet
          open={many}
          onClose={() => setMany(false)}
          place={place}
          existing={items ?? []}
          fieldType={fieldType}
          onAdded={(words) => {
            refresh(place.id);
            announce(`Added ${words} to ${place.name}`, null);
          }}
        />
      ) : null}
      <QuickSheet
        open={quick}
        onClose={() => setQuick(false)}
        place={place}
        items={items}
        keep={keep}
        placeName={(locationId) => (family ?? []).find((p) => p.id === locationId)?.name}
        onPutIn={() => setAdding(true)}
        onTakeOne={takeOne}
        taking={taking}
        onOpenItem={setOpen}
        onMoved={(item, movementId) => {
          refresh(place.id, place.householdId);
          announce(`Moved ${item.productName} here`, movementId);
        }}
      />
      <TakeOutSheet
        item={open}
        keep={keep}
        wine={isWineRack}
        placeType={fieldType}
        householdId={guest ? undefined : place.householdId}
        names={names}
        onUpdated={() => refresh(place.id)}
        onClose={() => setOpen(null)}
        onTaken={(before, after, amount, movementId) => {
          refresh(place.id);
          announce(tookOutMessage(before, after, amount, keep, isWineRack), movementId);
        }}
        onChanged={(message, movementId) => {
          refresh(place.id);
          announce(message, movementId);
        }}
      />
      {editing ? (
        <EditPlaceSheet
          open={!!editing}
          removeOnly={editing === "remove"}
          onClose={() => setEditing(false)}
          place={place}
          itemCount={count}
          boxCount={boxes.length}
          homes={boxes.length === 0 ? (family ?? []).filter((p) => !p.parentId && p.id !== place.id).map((p) => ({ id: p.id, name: p.name })) : []}
          people={members.filter((m) => m.role !== "family").map((m) => ({ userId: m.userId, name: m.displayName }))}
          me={me}
          canSetOwner={canChangeOwner(place.ownerId, me, members.find((m) => m.userId === me)?.role)}
          onSaved={async () => {
            const p = await loadPlace(place.id).catch(() => null);
            if (p) setPlace(p);
            refresh(place.id, place.householdId);
          }}
          onRemoved={() => router.replace("/")}
        />
      ) : null}
      {addingBox ? (
        <AddPlaceSheet
          open={addingBox}
          onClose={() => setAddingBox(false)}
          householdId={place.householdId}
          inside={{ id: place.id, name: place.name }}
          onAdded={() => refresh(place.id, place.householdId)}
        />
      ) : null}
      {sharing ? (
        <WhoUsesSheet
          open={sharing}
          onClose={() => setSharing(false)}
          place={parent && guest ? { id: parent.id, name: parent.name } : place}
          guest={guest}
          household={sharedBy ?? undefined}
          me={me}
          family={members.filter((m) => m.role === "family")}
          people={people}
          onChanged={reloadPeople}
          onLeft={() => router.replace("/")}
        />
      ) : null}
      {sticker ? <StickerSheet open={sticker} onClose={() => setSticker(false)} place={place} /> : null}
      <Sheet open={menu} onClose={() => setMenu(false)} title={place.name}>
        <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-card">
          {[
            { label: place.parentId ? "Edit this box" : "Edit this place", hint: "Name, kind and photo", Icon: IconPencil, run: () => setEditing("edit") },
            { label: "Sticker and QR label", hint: "Tap or scan to open this page", Icon: IconSticker, run: () => setSticker(true) },
            ...(place.parentId ? [] : [{ label: "Who else uses this?", hint: "Share it with family or a neighbour", Icon: IconPeople, run: () => setSharing(true) }]),
          ].map(({ label, hint, Icon, run }) => (
            <li key={label}>
              <button
                onClick={() => {
                  setMenu(false);
                  run();
                }}
                className="flex min-h-14 w-full items-center gap-3.5 px-4 py-2.5 text-left transition hover:bg-sunk"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sage text-forest">
                  <Icon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">{label}</span>
                  <span className="block text-[13px] text-mute">{hint}</span>
                </span>
                <IconChevronRight className="size-4 shrink-0 text-mute/60" />
              </button>
            </li>
          ))}
        </ul>
        <button
          onClick={() => {
            setMenu(false);
            setEditing("remove");
          }}
          className="mt-3 min-h-11 w-full text-[15px] font-semibold text-warn"
        >
          Remove {place.parentId ? "this box" : "this place"}…
        </button>
      </Sheet>
      <Toast toast={toast} onDone={clear} />
    </AppShell>
  );
}
