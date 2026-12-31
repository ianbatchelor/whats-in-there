"use client";

import { useHomeLayout } from "@/lib/homeLayout";
import { arrange } from "@/lib/domain/homeLayout";
import { CustomiseHomeSheet } from "@/components/home/CustomiseHomeSheet";
import { fieldPlaceType } from "@/lib/domain/itemFields";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { Session } from "@supabase/supabase-js";
import { Capacitor } from "@capacitor/core";
import { AuthGate } from "@/components/AuthGate";
import { AppShell, SectionLabel } from "@/components/AppShell";
import { Landing } from "@/components/landing/Landing";
import { SetupNeeded } from "@/components/SetupNeeded";
import { isConfigured } from "@/lib/config";
import { useSession } from "@/lib/hooks/useSession";
import { useHousehold } from "@/lib/hooks/useHousehold";
import { friendlyError } from "@/lib/supabase/errors";
import {
  SECTION_LABELS,
  countThings,
  groupPlaces,
  isKeepPlace,
  rollUp,
  sectionOf,
  topPlaceId,
  usedSections,
  type PlaceSection,
} from "@/lib/domain/places";
import { timeAgo } from "@/lib/domain/dates";
import { activitySentence } from "@/lib/domain/activity";
import type { StockItem } from "@/lib/domain/stock";
import { loadActivity, loadAttention, loadLent, type Activity } from "@/lib/stock";
import { isLongLent } from "@/lib/domain/lending";
import { itemStatus, needsAttention } from "@/lib/domain/status";
import { tookOutMessage, useQuickTake } from "@/components/stock/useQuickTake";
import { Splash } from "@/components/ui/Screen";
import { Avatar } from "@/components/ui/Avatar";
import { Notice } from "@/components/ui/Notice";
import { Tip } from "@/components/ui/Tip";
import { Button } from "@/components/ui/Button";
import { Toast } from "@/components/ui/Toast";
import { IconCheck, IconChevronRight, IconHandOver, IconLeaf, IconScan, IconSearch, IconSliders, IconStar } from "@/components/ui/icons";
import { placeType } from "@/components/home/placeTypes";
import { countdown, daysToChristmas, isChristmasRun, isChristmasTime } from "@/lib/domain/christmas";
import { AddPlaceSheet } from "@/components/home/AddPlaceSheet";
import { AddPlaceTile, GroupCard } from "@/components/home/PlaceCard";
import { BasketCard } from "@/components/home/BasketCard";
import { ChristmasCard } from "@/components/home/ChristmasCard";
import { FirstThingsTip, StarterPlaces } from "@/components/home/StarterPlaces";
import { SharedPlaceCards, useSharedWithMe } from "@/components/home/SharedPlaces";
import { JoinRequests } from "@/components/home/JoinRequests";
import { GuestHome } from "@/components/home/GuestHome";
import { usePlaceGuests } from "@/lib/hooks/usePlaceGuests";
import { useSeasonal, type Seasonal } from "@/components/home/SeasonalReminders";
import { ItemRow } from "@/components/stock/ItemRow";
import { TakeOutSheet } from "@/components/stock/TakeOutSheet";
import { useUndoToast } from "@/components/stock/useUndoToast";
import { ownerLabel } from "@/lib/domain/placeOwner";

export default function HomePage() {
  const { session, loading } = useSession();
  if (!isConfigured) return <SetupNeeded />;
  if (loading) return <Splash />;
  // Signed-out web visitors see the front page; the native apps go straight to sign-in.
  if (!session) return Capacitor.isNativePlatform() ? <AuthGate>{() => null}</AuthGate> : <Landing />;
  return <Home session={session} />;
}

function Home({ session }: { session: Session }) {
  // Family and guests with no home of their own get a Home of what's shared with them.
  const hh = useHousehold(session, { optional: true });
  if (hh.ready && !hh.current) return <GuestHome session={session} />;
  return <HouseholdHome session={session} hh={hh} />;
}

function HouseholdHome({ session, hh }: { session: Session; hh: ReturnType<typeof useHousehold> }) {
  const { current, members, places, names, placeById, error, version, refresh } = hh;
  const [adding, setAdding] = useState(false);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [attention, setAttention] = useState<StockItem[]>([]);
  const [lent, setLent] = useState<StockItem[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [section, setSection] = useState<PlaceSection | "all">("all");
  const [open, setOpen] = useState<StockItem | null>(null);
  const [customising, setCustomising] = useState(false);
  const { layout, save: saveLayout } = useHomeLayout(session.user.id);
  const seasonal = useSeasonal(current?.householdId, places);
  const shared = useSharedWithMe(version);
  const guests = usePlaceGuests(session.user.id, current, members, places);

  const loadExtras = useCallback(async () => {
    if (!current) return;
    try {
      const [acts, due, out] = await Promise.all([
        loadActivity(current.householdId, 40),
        loadAttention(current.householdId),
        loadLent(current.householdId).catch(() => []),
      ]);
      setLent(out);
      setActivity(acts);
      setAttention(due.filter((i) => needsAttention(i)));
    } catch (e) {
      hh.setError(friendlyError(e));
    }
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadExtras();
  }, [loadExtras, version]);

  const { toast, clear, announce } = useUndoToast(() => {
    refresh();
  });
  const { taking, takeOne, leaving } = useQuickTake(announce, refresh);

  if (error && !current) {
    return (
      <AppShell>
        <Notice>{error}</Notice>
        <Button variant="ghost" onClick={() => window.location.reload()}>
          Try again
        </Button>
      </AppShell>
    );
  }
  if (!current) return <Splash />;

  // Home shows the places that aren't inside anything; a box's things count towards its place.
  const topPlaces = places ? rollUp(places) : null;
  // Filters only help once there are enough places to look through.
  const sections = topPlaces && topPlaces.length >= 6 ? usedSections(topPlaces) : [];
  const shownPlaces = topPlaces && section !== "all" && sections.length > 1 ? topPlaces.filter((p) => sectionOf(p.type) === section) : topPlaces;
  // In the person's own order, without the kinds they've hidden from Home (Customise Home).
  const arranged = shownPlaces ? arrange(groupPlaces(shownPlaces), (g) => g.type, layout) : null;
  const groups = arranged?.shown ?? null;
  // Places other people let you into sit with your own, each saying whose it is.
  const sharedShown = arrange(
    (shared ?? []).filter((p) => section === "all" || sectionOf(p.type) === section),
    (p) => p.type,
    layout,
  ).shown;
  const hiddenKinds = arranged?.hidden ?? [];
  // Every kind this person has, for Customise Home: their own places and ones shared with them.
  const myKinds = [...new Set([...(topPlaces ? groupPlaces(topPlaces).map((g) => g.type) : []), ...(shared ?? []).map((p) => p.type)])];
  const total = places?.reduce((n, p) => n + p.itemCount, 0) ?? 0;
  const who = (id: string | null) => (id === session.user.id ? "You" : (id && names.get(id)) || "Someone");
  // Per place: how many are past a printed date, and how many are only close to one.
  const lateIn = new Map<string, number>();
  const soonIn = new Map<string, number>();
  for (const i of attention) {
    const m = itemStatus(i)?.tone === "late" ? lateIn : soonIn;
    const at = topPlaceId(i.locationId, placeById);
    m.set(at, (m.get(at) ?? 0) + 1);
  }
  const late = [...lateIn.values()].reduce((a, b) => a + b, 0);
  const sumOver = (m: Map<string, number>, ids: { id: string }[]) => ids.reduce((n, p) => n + (m.get(p.id) ?? 0), 0);
  // Tiles on Home: place groups, places shared with you, and "Add a place".
  const keptIn = (i: StockItem) => {
    const type = placeById.get(i.locationId)?.type;
    return !!type && isKeepPlace(type);
  };
  const shownAttention = showAll ? attention : attention.slice(0, 2);
  const firstName = hh.me?.displayName.trim().split(/\s+/)[0];

  // Lent things that have been away a month or more come up near the top, so they get asked for back.
  const longLent = lent.filter((i) => isLongLent(i)).length;

  const row = (item: StockItem, i: number) => (
    <ItemRow
      key={item.id}
      index={i}
      item={item}
      place={placeById.get(item.locationId)?.name}
      placeType={placeById.get(item.locationId)?.type}
      keep={keptIn(item)}
      // Only worth a column when someone else at home could have added it.
      addedBy={names.size > 1 ? (item.addedBy ? who(item.addedBy) : "") : undefined}
      onOpen={setOpen}
      onTakeOne={takeOne}
      taking={taking === item.id}
      leaving={leaving === item.id}
    />
  );

  const rail = (
    <>
      <section className="flex flex-col gap-3" aria-labelledby="rail-act">
        <div className="flex items-baseline justify-between">
          <SectionLabel id="rail-act">Activity</SectionLabel>
          <Link href="/activity/" className="text-[13px] font-semibold text-leaf">
            See all
          </Link>
        </div>
        {activity.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {activity.slice(0, 6).map((a) => (
              <li key={a.id} className="flex items-start gap-3">
                <Avatar
                  name={a.actor ? (names.get(a.actor) ?? "?") : "?"}
                  index={Math.max(
                    0,
                    members.findIndex((m) => m.userId === a.actor),
                  )}
                  size={30}
                />
                <span className="min-w-0 text-[13.5px] leading-snug">
                  <span className="font-semibold">{who(a.actor)}</span> {activitySentence(a, a.toLocationId ? placeById.get(a.toLocationId)?.name : undefined)}
                  <span className="block text-[12px] text-mute">
                    {a.locationId ? placeById.get(a.locationId)?.name : ""} · {timeAgo(a.at)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-mute">Nothing yet. Changes from everyone at home show up here.</p>
        )}
      </section>
    </>
  );

  // What needs using up comes before the places whenever there is any, so it's on the first screen.
  const urgentFirst = attention.length > 0;
  const today = (
    <>
        {places && places.length > 0 && total === 0 ? (
          <FirstThingsTip />
        ) : places && places.length > 0 ? (
          <section aria-labelledby="today-h" className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-card)]">
            <div className="flex items-baseline justify-between gap-3 px-4 pt-3.5 pb-1">
              <h2 id="today-h" className="font-serif text-[1.2rem] leading-tight font-semibold tracking-[-0.01em] text-forest">
                {attention.length > 0 ? "Use soon" : "Today"}
              </h2>
              {attention.length > 0 ? (
                <span className="truncate text-[13px] text-mute">
                  {late > 0 ? <span className="font-semibold text-late">{late} past {late === 1 ? "its" : "their"} date</span> : null}
                  {late > 0 && attention.length > late ? " · " : null}
                  {attention.length > late ? `${attention.length - late} to use soon` : null}
                </span>
              ) : null}
            </div>
            {attention.length > 0 ? (
              <>
                <ul className="divide-y divide-line">{shownAttention.map(row)}</ul>
                {attention.length > 2 ? (
                  <button onClick={() => setShowAll((v) => !v)} className="min-h-11 w-full border-t border-line px-4 text-left text-[14px] font-semibold text-leaf">
                    {showAll ? "Show fewer" : `Show all ${attention.length}`}
                  </button>
                ) : null}
              </>
            ) : (
              <p className="flex items-center gap-2.5 px-4 pt-1 pb-3.5 text-[14.5px] text-mute">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ok-bg text-ok" aria-hidden="true">
                  <IconCheck className="size-3.5" />
                </span>
                Nothing needs using up in the next two weeks.
              </p>
            )}
            <Reminders lent={lent} longLent={longLent} seasonal={seasonal} />
          </section>
        ) : null}
    </>
  );

  return (
    <AppShell wide roomy rail={rail}>
      {/* Greeting and search side by side only when there's room; beside the Activity rail they'd squeeze the greeting onto three lines. */}
      <header className="flex flex-col gap-4 2xl:flex-row 2xl:items-end 2xl:justify-between">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[13.5px] text-mute">
              {current.name} ·{" "}
              <span className="whitespace-nowrap">
                {new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
                {isChristmasRun() ? <IconStar className="ml-1.5 inline-block size-3.5 -translate-y-px text-[#c98a14]" /> : null}
              </span>
            </p>
            <h1 className="font-serif text-[1.65rem] leading-[1.1] font-semibold tracking-[-0.015em] text-forest sm:text-[2.3rem]">
              {greeting()}
              {firstName ? `, ${firstName}` : ""}
            </h1>
          </div>
          <div className="mt-1 flex shrink-0 items-center gap-2.5">
            <Link
              href="/help/"
              aria-label="Help"
              title="Help"
              className="grid size-[34px] place-items-center rounded-full border border-line bg-card font-display text-[15px] font-bold text-leaf transition hover:bg-sunk sm:hidden"
            >
              ?
            </Link>
            <Link href="/household/" className="flex items-center sm:hidden" aria-label="Household and members">
              {members.slice(0, 3).map((m, i) => (
                <span key={m.userId} className="-ml-2 rounded-full ring-2 ring-bg first:ml-0">
                  <Avatar name={m.displayName} index={i} size={34} />
                </span>
              ))}
            </Link>
          </div>
        </div>
        {/* On wide screens Help sits beside the search box, so it doesn't float in the middle of the greeting row. */}
        <div className="flex items-center gap-2.5">
        <div className="flex min-h-12 flex-1 items-center rounded-xl border border-line bg-card text-[15px] text-mute 2xl:w-80 2xl:flex-none">
          <Link href="/search/" className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-l-xl pl-4 transition hover:text-fg">
            <IconSearch className="size-5 shrink-0" />
            <span className="truncate">{total > 0 ? `Search ${countThings(total)}` : "Search everything you have"}</span>
          </Link>
          <Link
            href="/add/"
            aria-label="Scan a label"
            title="Scan a label"
            className="mr-1 grid size-10 shrink-0 place-items-center rounded-lg text-leaf transition hover:bg-sunk"
          >
            <IconScan className="size-5" />
          </Link>
        </div>
          <Link
            href="/help/"
            aria-label="Help"
            title="Help"
            className="hidden size-12 shrink-0 place-items-center rounded-xl border border-line bg-card font-display text-[16px] font-bold text-leaf transition hover:bg-sunk sm:grid"
          >
            ?
          </Link>
        </div>
      </header>

      <JoinRequests onChanged={refresh} />

      {total > 0 && total < 40 ? (
        <Tip id="home-plus">
          The <b>+</b> button adds anything: a label, a whole shelf, or a line on a list. Search finds it again, wherever it is.
        </Tip>
      ) : null}

      {error ? <Notice>{error}</Notice> : null}

      {places && places.length > 0 ? (
        <BasketCard
          householdId={current.householdId}
          places={places.map((p) => ({ id: p.id, name: p.name }))}
          version={version}
          onDone={(message) => {
            refresh();
            announce(message, null);
          }}
        />
      ) : null}

      {urgentFirst ? today : null}

      <section className="flex flex-col gap-3" aria-labelledby="places-h">
        <h2 id="places-h" className="sr-only">
          Places
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-3">
            <SectionLabel>Places</SectionLabel>
            {myKinds.length > 1 ? (
              <button
                onClick={() => setCustomising(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2 text-[13.5px] font-semibold text-leaf transition hover:bg-sunk"
              >
                <IconSliders className="size-[18px]" /> Customise
              </button>
            ) : null}
          </div>
          {sections.length > 1 ? (
            <div className="flex gap-1.5" role="group" aria-label="Show places">
              {(["all", ...sections] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setSection(s)}
                  aria-pressed={section === s}
                  className={`h-10 rounded-full border px-4 text-[13.5px] font-semibold transition ${
                    section === s ? "border-fg bg-fg text-bg" : "border-line bg-card text-mute hover:text-fg"
                  }`}
                >
                  {s === "all" ? "All" : SECTION_LABELS[s]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {groups === null ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="aspect-[4/3] animate-pulse rounded-[20px] bg-sunk sm:aspect-[5/4]" />
            ))}
          </ul>
        ) : places!.length === 0 ? (
          <StarterPlaces
            householdId={current.householdId}
            onAdded={refresh}
            onOwn={() => setAdding(true)}
            interests={layout.interests}
            onInterests={(interests) => saveLayout({ ...layout, interests })}
          />
        ) : (
          // Every place in a grid, phones included: a sideways row hid most of them behind a swipe.
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
            {groups.map((g, i) => (
              <GroupCard
                key={g.type}
                group={g}
                index={i}
                late={sumOver(lateIn, g.places)}
                soon={sumOver(soonIn, g.places)}
                shared={guests}
                whose={(owner, only) => ownerLabel(owner, session.user.id, hh.names, only)}
                big
              />
            ))}
            <SharedPlaceCards places={sharedShown} offset={groups.length} big />
            <AddPlaceTile onClick={() => setAdding(true)} big />
          </ul>
        )}
        {hiddenKinds.length > 0 ? (
          <p className="text-[13.5px] text-mute">
            Hidden from Home: {hiddenKinds.map((g) => placeType(g.type).plural).join(", ")}.{" "}
            <button onClick={() => setCustomising(true)} className="font-semibold text-leaf">
              Show or change
            </button>
          </p>
        ) : null}
      </section>


      {!urgentFirst ? today : null}

      {places && places.length > 0 && isChristmasRun() ? <ChristmasCard householdId={current.householdId} members={members} me={session.user.id} version={version} /> : null}

      <CustomiseHomeSheet open={customising} onClose={() => setCustomising(false)} types={myKinds} layout={layout} onChange={saveLayout} />
      <AddPlaceSheet open={adding} onClose={() => setAdding(false)} householdId={current.householdId} onAdded={refresh} />
      <TakeOutSheet
        item={open}
        placeName={open ? placeById.get(open.locationId)?.name : undefined}
        placeType={open ? fieldPlaceType(open.locationId, placeById) : undefined}
        keep={open ? keptIn(open) : false}
        householdId={current.householdId}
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

function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/**
 * One slim line each for things that have been lent a long time, Christmas and this season's jobs, at
 * the foot of the Today card, so Home stays short and the places stay near the top. The full lists
 * are under the Lists tab.
 */
function Reminders({ lent, longLent, seasonal }: { lent: StockItem[]; longLent: number; seasonal: Seasonal }) {
  const lines: { href: string; Icon: (p: { className?: string }) => React.ReactNode; text: string; late?: boolean }[] = [];
  if (longLent > 0) {
    const first = lent.find((i) => isLongLent(i));
    lines.push({
      href: "/lent/",
      Icon: IconHandOver,
      late: true,
      text:
        longLent === 1 && first
          ? `${first.productName}: with ${first.lentTo} over a month`
          : `${longLent} things have been lent over a month`,
    });
  }
  // In December Christmas has a card of its own on Home.
  if (isChristmasTime() && !isChristmasRun()) lines.push({ href: "/christmas/", Icon: IconStar, text: `Christmas: ${countdown(daysToChristmas()).toLowerCase()}` });
  const jobs = seasonal.shown ?? [];
  if (jobs.length > 0) {
    lines.push({
      href: "/season/",
      Icon: IconLeaf,
      text: jobs.length === 1 ? `${seasonal.season} job: ${jobs[0]!.title.charAt(0).toLowerCase()}${jobs[0]!.title.slice(1)}` : `${jobs.length} ${seasonal.season.toLowerCase()} jobs to do`,
    });
  }
  if (lines.length === 0) return null;
  return (
    <ul className="divide-y divide-line border-t border-line bg-sunk/35">
      {lines.map((l) => (
        <li key={l.href}>
          <Link href={l.href} className="flex min-h-12 items-center gap-3 px-4 py-2.5 text-[14.5px] transition hover:bg-sunk/50">
            <l.Icon className={`size-5 shrink-0 ${l.late ? "text-late" : "text-leaf"}`} />
            <span className="min-w-0 flex-1 truncate">{l.text}</span>
            <IconChevronRight className="size-4 shrink-0 text-mute/70" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
