"use client";

import { useState } from "react";
import { BookCover } from "@/components/books/Book";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { friendlyError } from "@/lib/supabase/errors";
import { answerBorrow, cancelBorrow, confirmBack, giveBack, notBackYet } from "@/lib/bookClubs";
import { loanSince, ordinal, sortLoans, type Loan } from "@/lib/domain/bookClubs";

/**
 * Borrowing at a glance: requests for your books (yes or no), books you've borrowed (given back),
 * your books that are out, and what you've asked for. Shows only what's there; nothing when empty.
 */
export function LoansPanel({ loans, showClub, onChanged }: { loans: Loan[]; showClub: boolean; onChanged: (message: string) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { toAnswer, borrowed, lentOut, asked, done } = sortLoans(loans);
  if (toAnswer.length + borrowed.length + lentOut.length + asked.length + done.length === 0) return null;

  async function act(key: string, fn: () => Promise<void>, message: string) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      onChanged(message);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  const club = (l: Loan) => (showClub ? ` · ${l.clubName}` : "");

  const row = (l: Loan, line: string, actions: React.ReactNode, extra?: React.ReactNode) => (
    <li key={l.id} className="flex gap-3 border-b border-line p-3 last:border-b-0">
      <BookCover title={l.title} author={l.author} coverId={l.coverId} className="w-10 self-start text-[7px]" look={false} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="min-w-0">
          <span className="block truncate font-semibold">{l.title}</span>
          <span className="block text-[13.5px] text-mute">{line}</span>
        </span>
        {extra}
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
    </li>
  );

  const section = (title: string, items: Loan[], render: (l: Loan) => React.ReactNode) =>
    items.length ? (
      <section className="flex flex-col gap-2" aria-label={title}>
        <h3 className="font-display text-sm font-bold">
          {title} · {items.length}
        </h3>
        <ul className="overflow-hidden rounded-2xl border border-line bg-card">{items.map(render)}</ul>
      </section>
    ) : null;

  return (
    <div className="flex flex-col gap-4">
      {error ? <Notice>{error}</Notice> : null}
      {section("Asking to borrow your books", toAnswer, (l) =>
        row(
          l,
          `${l.otherName} asked${l.placeInLine && l.placeInLine > 1 ? ` · ${ordinal(l.placeInLine)} in line` : ""}${club(l)}${l.bookOut ? " · it's lent out now" : ""}`,
          <>
            {l.bookOut || (l.placeInLine ?? 1) > 1 ? null : <Button onClick={() => act(`${l.id}:yes`, () => answerBorrow(l.id, true), `${l.title} is lent to ${l.otherName}.`)} busy={busy === `${l.id}:yes`} className="min-h-10 px-4 text-[14px]">
              Yes, lend it
            </Button>}
            <Button variant="ghost" onClick={() => act(`${l.id}:no`, () => answerBorrow(l.id, false), `We've told ${l.otherName} not this time.`)} busy={busy === `${l.id}:no`} className="min-h-10 px-4 text-[14px]">
              {l.bookOut || (l.placeInLine ?? 1) > 1 ? "Say no" : "Not now"}
            </Button>
          </>,
          l.message ? <p className="rounded-xl bg-sunk px-3 py-2 text-[14px]">“{l.message}”</p> : null,
        ),
      )}
      {section("Books you've borrowed", borrowed, (l) =>
        l.givenBackAt
          ? row(l, `You've said it's back. Waiting for ${l.otherName} to confirm${club(l)}`, null)
          : row(
              l,
              `From ${l.otherName} ${loanSince(l.lentOn)}${club(l)}`,
              <Button variant="ghost" onClick={() => act(`${l.id}:back`, () => giveBack(l.id), `Thanks. We've asked ${l.otherName} to confirm it's home.`)} busy={busy === `${l.id}:back`} className="min-h-10 px-4 text-[14px]">
                Given back
              </Button>,
            ),
      )}
      {section("Your books that are out", lentOut, (l) =>
        l.givenBackAt
          ? row(
              l,
              `${l.otherName} says it's back${club(l)}. Is it home?`,
              <>
                <Button onClick={() => act(`${l.id}:ok`, () => confirmBack(l.id), `${l.title} is back home.`)} busy={busy === `${l.id}:ok`} className="min-h-10 px-4 text-[14px]">
                  Yes, it&apos;s back
                </Button>
                <Button variant="ghost" onClick={() => act(`${l.id}:not`, () => notBackYet(l.id), `We've told ${l.otherName} it isn't back yet.`)} busy={busy === `${l.id}:not`} className="min-h-10 px-4 text-[14px]">
                  Not yet
                </Button>
              </>,
            )
          : row(
              l,
              `With ${l.otherName} ${loanSince(l.lentOn)}${club(l)}`,
              <Button variant="ghost" onClick={() => act(`${l.id}:ok`, () => confirmBack(l.id), `${l.title} is back home.`)} busy={busy === `${l.id}:ok`} className="min-h-10 px-4 text-[14px]">
                It&apos;s back
              </Button>,
            ),
      )}
      {section("You've asked for", asked, (l) =>
        row(
          l,
          l.bookOut || (l.placeInLine ?? 1) > 1
            ? `${ordinal(l.placeInLine ?? 1)} in line for ${l.otherName}'s copy${club(l)}`
            : `Waiting for ${l.otherName}${club(l)}`,
          <Button variant="quiet" onClick={() => act(`${l.id}:cancel`, () => cancelBorrow(l.id), "Request withdrawn.")} busy={busy === `${l.id}:cancel`} className="min-h-10 px-0 text-[14px]">
            Withdraw
          </Button>,
        ),
      )}
      {section("Recently", done.slice(0, 5), (l) =>
        row(
          l,
          l.status === "returned"
            ? l.side === "borrower"
              ? `Given back to ${l.otherName}`
              : `Back from ${l.otherName}`
            : l.side === "borrower"
              ? `${l.otherName} couldn't lend it this time`
              : `You said not now to ${l.otherName}`,
          null,
        ),
      )}
    </div>
  );
}
