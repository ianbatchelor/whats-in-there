"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { AuthGate } from "@/components/AuthGate";
import { AppShell } from "@/components/AppShell";
import { HouseholdLoading, PageHeader } from "@/components/common/PageHeader";
import { EmailFirst, useIsTrial } from "@/components/account/AddEmail";
import { useHousehold } from "@/lib/hooks/useHousehold";
import { useQueryParam } from "@/lib/hooks/useQueryParam";
import { friendlyError } from "@/lib/supabase/errors";
import { clubLine, type BookClub, type Loan } from "@/lib/domain/bookClubs";
import { createClub, loadClubs, loadLoans } from "@/lib/bookClubs";
import { LoansPanel } from "@/components/bookClubs/LoansPanel";
import { Toast, type ToastData } from "@/components/ui/Toast";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Sheet } from "@/components/ui/Sheet";
import { BookStack } from "@/components/books/Book";
import { IconChevronRight, IconLock, IconPeople, IconPlus } from "@/components/ui/icons";

export default function BookClubsPage() {
  return <AuthGate>{(session) => <BookClubs session={session} />}</AuthGate>;
}

/** Every Book Club you're in, and a way to start one. Works without a home in the app. */
function BookClubs({ session }: { session: Session }) {
  const router = useRouter();
  const trial = useIsTrial();
  const { error, setError } = useHousehold(session, { optional: true });
  const said = useQueryParam("said");
  const [clubs, setClubs] = useState<BookClub[] | null>(null);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [starting, setStarting] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [c, l] = await Promise.all([loadClubs(), loadLoans().catch(() => [] as Loan[])]);
      setClubs(c);
      setLoans(l);
    } catch (e) {
      setError(friendlyError(e));
      setClubs([]);
    }
  }, [setError]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setFormError("Give the club a name.");
    setBusy(true);
    setFormError(null);
    try {
      const id = await createClub(name);
      router.push(`/book-club/?id=${id}&new=1`);
    } catch (err) {
      setFormError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Book Clubs"
        back={{ href: "/lists/", label: "Lists" }}
        sub="Share books from your shelves with friends, family or neighbours, and see who has what."
      />
      {/* Under the intro, not squeezed beside it. */}
      {clubs && clubs.length > 0 ? (
        <Button variant="ghost" onClick={() => setStarting(true)} className="w-full">
          <IconPlus /> Start a Book Club
        </Button>
      ) : null}
      {said ? <Notice tone="success">{said.slice(0, 200)}</Notice> : null}
      {error ? <Notice>{error}</Notice> : null}
      <LoansPanel
        loans={loans}
        showClub={(clubs?.length ?? 0) > 1}
        onChanged={(message) => {
          setToast((t) => ({ id: (t?.id ?? 0) + 1, message }));
          refresh();
        }}
      />
      {!clubs ? (
        <HouseholdLoading />
      ) : clubs.length === 0 ? (
        <section className="flex flex-col items-center gap-4 rounded-[var(--radius-card)] border border-line bg-card px-5 py-8 text-center shadow-[var(--shadow-card)]">
          <BookStack index={0} count={3} className="w-20" />
          <h2 className="font-serif text-[1.35rem] font-semibold text-forest">Start a Book Club</h2>
          <p className="max-w-sm text-[15px] text-mute">
            Invite people with a link. Each of you picks which books to share, and you can browse everyone&apos;s shelf in one place.
          </p>
          <ul className="flex max-w-sm flex-col gap-2 text-left text-[14.5px]">
            <li className="flex gap-2.5">
              <IconLock className="mt-0.5 size-[18px] shrink-0 text-leaf" />
              <span>Nothing is shared until you choose. Members never see the rest of your home.</span>
            </li>
            <li className="flex gap-2.5">
              <IconPeople className="mt-0.5 size-[18px] shrink-0 text-leaf" />
              <span>Up to 50 people. Members see each other&apos;s names, never email addresses.</span>
            </li>
          </ul>
          <Button onClick={() => setStarting(true)}>
            <IconPlus /> Start a Book Club
          </Button>
        </section>
      ) : (
        <ul className="flex flex-col gap-3">
          {clubs.map((c, i) => (
            <li key={c.id} className="rise" style={{ animationDelay: `${i * 40}ms` }}>
              <Link
                href={`/book-club/?id=${c.id}`}
                className="flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)] transition hover:bg-sunk/50"
              >
                <BookStack index={i} count={Math.min(c.books, 9)} className="w-12" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-serif text-[1.2rem] font-semibold text-forest">{c.name}</span>
                  <span className="block text-[14px] text-mute">{clubLine(c)}</span>
                  <span className="block text-[13px] text-mute">
                    {c.mine === 0 ? "You haven't shared any books yet" : c.mine === 1 ? "You share 1 book" : `You share ${c.mine} books`}
                    {c.isOrganiser ? " · You organise it" : ""}
                  </span>
                </span>
                <IconChevronRight className="size-5 shrink-0 text-mute" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={starting} onClose={() => setStarting(false)} title="Start a Book Club">
        {trial ? (
          <EmailFirst what="start a Book Club" />
        ) : (
          <form onSubmit={start} className="flex flex-col gap-4">
            <Field
              label="What's it called?"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              placeholder="Thursday readers"
              autoFocus
              required
            />
            <p className="text-[14px] text-mute">Next you can invite people and pick which of your books to share.</p>
            {formError ? <Notice>{formError}</Notice> : null}
            <Button type="submit" busy={busy} className="w-full">
              Start the club
            </Button>
          </form>
        )}
      </Sheet>
      <Toast toast={toast} onDone={() => setToast(null)} />
    </AppShell>
  );
}
