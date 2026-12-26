"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { AuthGate } from "@/components/AuthGate";
import { AppShell, SectionLabel } from "@/components/AppShell";
import { HouseholdLoading, PageHeader } from "@/components/common/PageHeader";
import { Notice } from "@/components/ui/Notice";
import { EmptyNote } from "@/components/ui/EmptyNote";
import { buttonBase, buttonStyles } from "@/components/ui/Button";
import { IconBasket, IconCheck, IconChevronLeft, IconChevronRight, IconSearch, IconUndo } from "@/components/ui/icons";
import { useHousehold } from "@/lib/hooks/useHousehold";
import { useQueryParam } from "@/lib/hooks/useQueryParam";
import { useShopStore } from "@/lib/hooks/useShopStore";
import { friendlyError } from "@/lib/supabase/errors";
import { loadEntries, loadList, setDone } from "@/lib/ownLists";
import { loadList as loadShopping, setBought } from "@/lib/shopping";
import { hasTypedTick, photoPages, searchTerms, STORES, type Store } from "@/lib/domain/supermarkets";

export default function ShopOnlinePage() {
  return <AuthGate>{(session) => <ShopOnline session={session} />}</AuthGate>;
}

/** One line of the list, whichever list it came from. */
type Line = { id: string; text: string; note: string | null; done: boolean; addedAt: string };

/** ?id=<list id> for one of your own lists, or ?id=shopping for the household's shopping list. */
function ShopOnline({ session }: { session: Session }) {
  const id = useQueryParam("id");
  const isShopping = id === "shopping";
  const { current, error, setError } = useHousehold(session, { optional: !isShopping });
  const [store, chooseStore] = useShopStore();
  const [title, setTitle] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [mode, setMode] = useState<"one" | "photo">("one");
  /** Skipped for now: sent to the end of the queue on this visit only. */
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!id) return;
    try {
      if (isShopping) {
        if (!current) return;
        setTitle("Shopping list");
        const items = await loadShopping(current.householdId);
        setLines(items.map((i) => ({ id: i.id, text: i.name, note: i.brand, done: !!i.boughtAt, addedAt: i.addedAt })));
      } else {
        const l = await loadList(id);
        setTitle(l?.title ?? null);
        const entries = l ? await loadEntries([l.id]) : [];
        setLines(entries.map((e) => ({ id: e.id, text: e.text, note: e.note, done: !!e.doneAt, addedAt: e.addedAt })));
      }
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [id, isShopping, current, setError]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  const tick = async (line: Line, done: boolean) => {
    setBusy(line.id);
    setError(null);
    // Show it straight away; the list on the other screen catches up from the database.
    setLines((ls) => ls?.map((l) => (l.id === line.id ? { ...l, done } : l)) ?? null);
    try {
      if (isShopping) await setBought(line.id, done);
      else await setDone(line.id, done);
    } catch (e) {
      setError(friendlyError(e));
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const { queue, marked, done } = useMemo(() => {
    const all = [...(lines ?? [])].sort((a, b) => a.addedAt.localeCompare(b.addedAt));
    const open = all.filter((l) => !l.done);
    const fresh = open.filter((l) => !hasTypedTick(l.text));
    const byQueue = [...fresh.filter((l) => !skipped.includes(l.id)), ...skipped.map((s) => fresh.find((l) => l.id === s)).filter((l): l is Line => !!l)];
    return { queue: byQueue, marked: open.filter((l) => hasTypedTick(l.text)), done: all.filter((l) => l.done) };
  }, [lines, skipped]);

  const backHref = isShopping ? "/list/" : `/my-list/?id=${id ?? ""}`;
  const total = queue.length + marked.length + done.length;
  const next = queue[0];

  return (
    <AppShell>
      <PageHeader title={`Shop at ${store.name}`} back={{ href: backHref, label: title ?? "Back" }} sub={title ? `From ${title}` : undefined} />

      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Which supermarket">
        {STORES.map((s) => (
          <button
            key={s.id}
            role="radio"
            aria-checked={s.id === store.id}
            onClick={() => chooseStore(s.id)}
            className={`min-h-10 rounded-full px-3.5 text-[14.5px] font-semibold ring-1 ring-inset ${s.id === store.id ? "bg-forest text-white ring-forest dark:text-bg" : "bg-card text-fg ring-line"}`}
          >
            {s.name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 rounded-2xl bg-sunk p-1" role="tablist" aria-label="How to shop it">
        {(
          [
            ["one", "One by one"],
            ["photo", store.id === "sainsburys" ? "Photo for SmartLists" : "Photo view"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`min-h-11 rounded-xl px-2 text-[14.5px] font-semibold ${mode === m ? "bg-card text-fg shadow-[var(--shadow-card)]" : "text-mute"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? <Notice>{error}</Notice> : null}

      {lines === null ? (
        <HouseholdLoading />
      ) : total === 0 ? (
        <EmptyNote Icon={IconBasket} art="nothing-to-buy">Nothing on this list yet.</EmptyNote>
      ) : mode === "photo" ? (
        <PhotoView store={store} lines={queue.map((l) => l.text)} />
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <p className="text-[14.5px] text-mute">
              <b className="text-fg">{done.length}</b> of {total} in your trolley
            </p>
            <div className="h-2 overflow-hidden rounded-full bg-sunk" aria-hidden="true">
              <div className="h-full rounded-full bg-go transition-[width]" style={{ width: `${Math.round((done.length / total) * 100)}%` }} />
            </div>
          </div>

          {next ? (
            <section aria-labelledby="next-h" className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)]">
              <p id="next-h" className="text-[13px] font-bold tracking-wide text-mute uppercase">
                Next up
              </p>
              <p className="font-serif text-[1.75rem] leading-tight font-semibold text-forest">{next.text}</p>
              {next.note ? <p className="-mt-2 text-[14.5px] text-mute">{next.note}</p> : null}
              <FindButtons store={store} text={next.text} big />
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => tick(next, true)}
                  disabled={busy === next.id}
                  className={`${buttonBase} ${buttonStyles.ink} flex-1`}
                >
                  <IconCheck className="size-[18px]" /> In the trolley
                </button>
                <button
                  onClick={() => setSkipped((s) => [...s.filter((x) => x !== next.id), next.id])}
                  disabled={queue.length < 2}
                  className={`${buttonBase} ${buttonStyles.ghost} disabled:opacity-40`}
                >
                  Skip for now
                </button>
              </div>
              <p className="text-[13.5px] text-mute">
                Tap <b className="text-fg">Find</b>, add the one you want in {store.name}, then come back and tap <b className="text-fg">In the trolley</b>.
              </p>
            </section>
          ) : (
            <EmptyNote Icon={IconCheck} art="all-done">That&apos;s everything. Check your trolley in {store.name} and book a slot.</EmptyNote>
          )}

          {queue.length > 1 ? (
            <section aria-labelledby="rest-h" className="flex flex-col gap-2.5">
              <SectionLabel id="rest-h">
                Still to find <span className="font-semibold text-mute">· {queue.length - 1}</span>
              </SectionLabel>
              <LineList lines={queue.slice(1)} store={store} busy={busy} onTick={tick} />
            </section>
          ) : null}

          {marked.length > 0 ? (
            <section aria-labelledby="marked-h" className="flex flex-col gap-2.5">
              <SectionLabel id="marked-h">
                You put a ✅ by these <span className="font-semibold text-mute">· {marked.length}</span>
              </SectionLabel>
              <p className="-mt-1 text-[13.5px] text-mute">So they&apos;re left out of the walk-through. Find them here if you still need any.</p>
              <LineList lines={marked} store={store} busy={busy} onTick={tick} />
            </section>
          ) : null}

          {done.length > 0 ? (
            <section aria-labelledby="done-h" className="flex flex-col gap-2.5">
              <SectionLabel id="done-h">
                In your trolley <span className="font-semibold text-mute">· {done.length}</span>
              </SectionLabel>
              <ul className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-card)]">
                {done.map((l) => (
                  <li key={l.id} className="flex items-center gap-3 border-b border-line py-1.5 pr-2 pl-4 last:border-b-0">
                    <span className="min-w-0 flex-1 text-[15px] text-mute line-through decoration-mute/50">{l.text}</span>
                    <button
                      onClick={() => tick(l, false)}
                      disabled={busy === l.id}
                      aria-label={`Put ${l.text} back on the list`}
                      className="grid size-11 shrink-0 place-items-center rounded-full text-mute hover:text-fg"
                    >
                      <IconUndo className="size-[18px]" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </AppShell>
  );
}

/** One "Find" per thing to search for: "Sprouts, parmesan" gets two. */
function FindButtons({ store, text, big = false }: { store: Store; text: string; big?: boolean }) {
  const terms = searchTerms(text);
  if (big && terms.length === 1) {
    return (
      <a href={store.search(terms[0]!)} target="_blank" rel="noopener noreferrer" className={`${buttonBase} ${buttonStyles.go}`}>
        <IconSearch className="size-[18px]" /> Find in {store.name}
      </a>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      {terms.map((t) => (
        <a
          key={t}
          href={store.search(t)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Find ${t} in ${store.name}`}
          className={
            big
              ? `${buttonBase} ${buttonStyles.go} px-4`
              : "inline-flex min-h-9 items-center gap-1.5 rounded-full bg-go/10 px-3 text-[14px] font-semibold text-leaf ring-1 ring-inset ring-go/25"
          }
        >
          <IconSearch className={big ? "size-[18px]" : "size-4"} /> {big ? `Find ${t}` : terms.length === 1 ? "Find" : t}
        </a>
      ))}
    </div>
  );
}

function LineList({ lines, store, busy, onTick }: { lines: Line[]; store: Store; busy: string | null; onTick: (l: Line, done: boolean) => void }) {
  return (
    <ul className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-card)]">
      {lines.map((l) => (
        <li key={l.id} className="flex items-center gap-2 border-b border-line py-2 pr-3 pl-1 last:border-b-0">
          <button
            onClick={() => onTick(l, true)}
            disabled={busy === l.id}
            aria-label={`${l.text} is in the trolley`}
            className="grid size-11 shrink-0 place-items-center"
          >
            <span className="grid size-7 place-items-center rounded-lg border-2 border-line text-transparent hover:border-leaf">
              <IconCheck className="size-4" />
            </span>
          </button>
          {searchTerms(l.text).length === 1 ? (
            <>
              <span className="min-w-0 flex-1 py-1 text-[15.5px] leading-snug text-fg">{l.text}</span>
              <FindButtons store={store} text={l.text} />
            </>
          ) : (
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 py-1">
              <span className="text-[15.5px] leading-snug text-fg">{l.text}</span>
              <FindButtons store={store} text={l.text} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * The list big and plain, for a supermarket's "photo of a list" to read. Sainsbury's SmartLists only
 * takes a photo (or speaking), so this is meant to be shown on a laptop or iPad and photographed.
 */
function PhotoView({ store, lines }: { store: Store; lines: string[] }) {
  const pages = photoPages(lines);
  const [page, setPage] = useState(0);
  const at = Math.min(page, Math.max(0, pages.length - 1));
  const shown = pages[at] ?? [];
  const start = at * (pages[0]?.length ?? 0);
  return (
    <>
      <p className="text-[14.5px] leading-snug text-mute">
        {store.id === "sainsburys" ? (
          <>
            Open this page on a laptop or iPad. Then on your phone, in the Sainsbury&apos;s app, go to <b className="text-fg">Favourites › Lists</b>, tap{" "}
            <b className="text-fg">Take a photo of a list</b> and point the camera at the screen.
          </>
        ) : (
          <>A clear copy of what&apos;s left to buy, to photograph or print.</>
        )}
        {pages.length > 1 ? " Long lists come in pages, so each photo stays sharp." : null}
      </p>
      {lines.length === 0 ? (
        <EmptyNote Icon={IconCheck} art="nothing-to-buy">Nothing left to buy.</EmptyNote>
      ) : (
        <ol className="flex flex-col gap-1 rounded-[var(--radius-card)] bg-white px-6 py-5 text-black shadow-[var(--shadow-card)] ring-1 ring-black/10" start={start + 1}>
          {shown.map((t, i) => (
            <li key={`${start + i}-${t}`} className="flex gap-3 text-[24px] leading-[1.35] font-semibold">
              <span className="w-8 shrink-0 text-right text-black/40 tabular-nums">{start + i + 1}.</span>
              <span className="min-w-0">{t}</span>
            </li>
          ))}
        </ol>
      )}
      {pages.length > 1 ? (
        <div className="flex items-center justify-between gap-3">
          <button onClick={() => setPage(at - 1)} disabled={at === 0} className={`${buttonBase} ${buttonStyles.ghost} disabled:opacity-40`}>
            <IconChevronLeft className="size-[18px]" /> Back
          </button>
          <span className="text-[14.5px] font-semibold text-mute">
            Photo {at + 1} of {pages.length}
          </span>
          <button onClick={() => setPage(at + 1)} disabled={at >= pages.length - 1} className={`${buttonBase} ${buttonStyles.ghost} disabled:opacity-40`}>
            Next <IconChevronRight className="size-[18px]" />
          </button>
        </div>
      ) : null}
    </>
  );
}
