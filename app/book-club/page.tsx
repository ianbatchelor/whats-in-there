"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { AuthGate } from "@/components/AuthGate";
import { AppShell } from "@/components/AppShell";
import { HouseholdLoading, PageHeader } from "@/components/common/PageHeader";
import { ClubPeopleSheet } from "@/components/bookClubs/ClubPeopleSheet";
import { ShareBooksSheet } from "@/components/bookClubs/ShareBooksSheet";
import { ClubBookRow } from "@/components/bookClubs/ClubBookRow";
import { AskSheet } from "@/components/bookClubs/AskSheet";
import { LoansPanel } from "@/components/bookClubs/LoansPanel";
import { useHousehold } from "@/lib/hooks/useHousehold";
import { matchKey } from "@/lib/domain/books";
import { useQueryParam } from "@/lib/hooks/useQueryParam";
import { friendlyError } from "@/lib/supabase/errors";
import { NO_FILTER, clubLine, filterShelf, shelfGenres, type BookClub, type ClubBook, type ClubPerson, type ShelfFilter, type Loan } from "@/lib/domain/bookClubs";
import { cancelBorrow, giveBack, loadClubPeople, loadClubs, loadLoans, loadShelf } from "@/lib/bookClubs";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { EmptyNote } from "@/components/ui/EmptyNote";
import { Toast, type ToastData } from "@/components/ui/Toast";
import { IconBook, IconPeople, IconPlus, IconSearch } from "@/components/ui/icons";

export default function BookClubPage() {
  return <AuthGate>{(session) => <Club session={session} />}</AuthGate>;
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`min-h-9 shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition ${on ? "bg-go text-on-go" : "bg-sunk text-fg/80 hover:text-fg"}`}
    >
      {children}
    </button>
  );
}

function Club({ session }: { session: Session }) {
  const me = session.user.id;
  const router = useRouter();
  const id = useQueryParam("id");
  const isNew = useQueryParam("new") === "1";
  const { current, error, setError } = useHousehold(session, { optional: true });
  // undefined while loading; null when it doesn't exist or you're not in it.
  const [club, setClub] = useState<BookClub | null | undefined>(undefined);
  const [people, setPeople] = useState<ClubPerson[]>([]);
  const [shelf, setShelf] = useState<ClubBook[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [asking, setAsking] = useState<ClubBook | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<ShelfFilter>(NO_FILTER);
  const [managing, setManaging] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);
  const say = (message: string) => setToast((t) => ({ id: (t?.id ?? 0) + 1, message }));

  const refresh = useCallback(async () => {
    if (!id) return setClub(null);
    try {
      const [clubs, p, s, l] = await Promise.all([loadClubs(), loadClubPeople(id), loadShelf(id), loadLoans().catch(() => [] as Loan[])]);
      setClub(clubs.find((c) => c.id === id) ?? null);
      setPeople(p);
      setShelf(s);
      setLoans(l.filter((x) => x.clubId === id));
    } catch (e) {
      setError(friendlyError(e));
      setClub(null);
    }
  }, [id, setError]);

  useEffect(() => {
    if (id === undefined) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [id, refresh]);

  // A club you just started opens the invitation straight away.
  useEffect(() => {
    if (isNew && club?.isOrganiser) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setManaging(true);
      window.history.replaceState(null, "", `/book-club/?id=${club.id}`);
    }
  }, [isNew, club]);

  const shown = useMemo(() => filterShelf(shelf, filter), [shelf, filter]);
  // The same book on more than one member's shelf.
  const copies = useMemo(() => {
    const m = new Map<string, ClubBook[]>();
    for (const b of shelf) {
      const k = matchKey(b.title);
      if (k.length >= 2) m.set(k, [...(m.get(k) ?? []), b]);
    }
    return m;
  }, [shelf]);
  const alsoWith = (b: ClubBook) =>
    (copies.get(matchKey(b.title)) ?? []).filter((o) => o.itemId !== b.itemId).map((o) => (o.sharedBy === me ? "You" : o.ownerName.split(" ")[0]!));
  const genres = useMemo(() => shelfGenres(shelf), [shelf]);
  const owners = useMemo(() => people.filter((p) => p.books > 0), [people]);
  const available = shelf.filter((b) => b.available).length;
  const mine = shelf.filter((b) => b.sharedBy === me).length;

  if (club === undefined) {
    return (
      <AppShell>
        <HouseholdLoading />
      </AppShell>
    );
  }
  if (!club) {
    return (
      <AppShell>
        <PageHeader title="Book Club" back={{ href: "/book-clubs/", label: "Book Clubs" }} />
        {error ? <Notice>{error}</Notice> : null}
        <EmptyNote Icon={IconPeople}>This Book Club has ended, or you&apos;re no longer in it.</EmptyNote>
      </AppShell>
    );
  }

  const set = (f: Partial<ShelfFilter>) => setFilter((x) => ({ ...x, ...f }));

  async function rowAct(b: ClubBook, fn: () => Promise<void>, message: string) {
    setRowBusy(b.itemId);
    try {
      await fn();
      say(message);
      await refresh();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setRowBusy(null);
    }
  }

  return (
    <AppShell>
      <PageHeader
        title={club.name}
        back={{ href: "/book-clubs/", label: "Book Clubs" }}
        sub={clubLine(club)}
        action={
          <Button variant="ghost" onClick={() => setManaging(true)} className="min-h-12 px-4">
            <IconPeople className="size-[18px]" /> {club.isOrganiser ? "Invite" : "People"}
          </Button>
        }
      />
      {error ? <Notice>{error}</Notice> : null}

      <section className="flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)]">
        <IconBook className="size-6 shrink-0 text-leaf" />
        <p className="min-w-0 flex-1 text-[14.5px]">
          {mine === 0 ? "You haven't shared any of your books here yet." : `You share ${mine === 1 ? "1 book" : `${mine} books`} here.`}
        </p>
        <Button onClick={() => setSharing(true)} className="min-h-11 shrink-0 px-4">
          <IconPlus /> {mine === 0 ? "Share books" : "Change"}
        </Button>
      </section>

      <LoansPanel
        loans={loans}
        showClub={false}
        onChanged={(message) => {
          say(message);
          refresh();
        }}
      />

      {shelf.length === 0 ? (
        <EmptyNote Icon={IconBook}>
          The shelf is empty for now. When people share books, they show here with who has them and whether they&apos;re in.
        </EmptyNote>
      ) : (
        <section aria-labelledby="club-shelf" className="flex flex-col gap-3">
          <h2 id="club-shelf" className="sr-only">
            The club&apos;s shelf
          </h2>
          <label className="flex min-h-12 items-center gap-2 rounded-xl border border-line bg-card px-3">
            <IconSearch className="size-5 text-mute" />
            <span className="sr-only">Search the shelf</span>
            <input
              value={filter.query}
              onChange={(e) => set({ query: e.target.value })}
              placeholder="Title, author or genre"
              className="min-w-0 flex-1 bg-transparent py-2 outline-none"
              type="search"
            />
          </label>
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter the shelf">
            <Chip on={!filter.owner && !filter.availableOnly && !filter.genre} onClick={() => set({ owner: null, availableOnly: false, genre: null })}>
              All <span className="opacity-70">{shelf.length}</span>
            </Chip>
            <Chip on={filter.availableOnly} onClick={() => set({ availableOnly: !filter.availableOnly })}>
              Available now <span className="opacity-70">{available}</span>
            </Chip>
            {owners.length > 1
              ? owners.map((p) => (
                  <Chip key={p.userId} on={filter.owner === p.userId} onClick={() => set({ owner: filter.owner === p.userId ? null : p.userId })}>
                    {p.userId === me ? "Mine" : `${p.name}'s`} <span className="opacity-70">{p.books}</span>
                  </Chip>
                ))
              : null}
            {genres.slice(0, 8).map((g) => (
              <Chip key={g} on={filter.genre === g} onClick={() => set({ genre: filter.genre === g ? null : g })}>
                {g}
              </Chip>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="text-mute">No books match. Try fewer words or another filter.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {shown.map((b) => (
                <ClubBookRow
                  key={b.itemId}
                  book={b}
                  mine={b.sharedBy === me}
                  alsoWith={alsoWith(b)}
                  busy={rowBusy === b.itemId}
                  onAsk={() => setAsking(b)}
                  onWithdraw={b.myRequest ? () => rowAct(b, () => cancelBorrow(b.myRequest!), "Request withdrawn.") : undefined}
                  onGiveBack={b.myRequest ? () => rowAct(b, () => giveBack(b.myRequest!), `Thanks. We've asked ${b.ownerName} to confirm it's home.`) : undefined}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      <ClubPeopleSheet
        open={managing}
        onClose={() => setManaging(false)}
        club={club}
        people={people}
        me={me}
        onChanged={refresh}
        onGone={(message) => {
          setManaging(false);
          router.replace(`/book-clubs/?said=${encodeURIComponent(message)}`);
        }}
      />
      <ShareBooksSheet
        open={sharing}
        onClose={() => setSharing(false)}
        clubId={club.id}
        clubName={club.name}
        householdId={current?.householdId ?? null}
        me={me}
        onSaved={(message) => {
          setSharing(false);
          say(message);
          refresh();
        }}
      />
      <AskSheet
        book={asking}
        clubId={club.id}
        onClose={() => setAsking(null)}
        onAsked={(message) => {
          setAsking(null);
          say(message);
          refresh();
        }}
      />
      <Toast toast={toast} onDone={() => setToast(null)} />
    </AppShell>
  );
}
