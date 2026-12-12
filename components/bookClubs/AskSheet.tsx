"use client";

import { useEffect, useState } from "react";
import { EmailFirst, useIsTrial } from "@/components/account/AddEmail";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { BookCover } from "@/components/books/Book";
import { friendlyError } from "@/lib/supabase/errors";
import { askToBorrow } from "@/lib/bookClubs";
import type { ClubBook } from "@/lib/domain/bookClubs";

/** Asks the book's owner to borrow it, with an optional note. */
export function AskSheet({ book, clubId, onClose, onAsked }: { book: ClubBook | null; clubId: string; onClose: () => void; onAsked: (message: string) => void }) {
  const trial = useIsTrial();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setMessage("");
    setError(null);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [book?.itemId]);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (!book) return;
    setBusy(true);
    setError(null);
    try {
      await askToBorrow(clubId, book.itemId, message);
      onAsked(`Asked ${book.ownerName}. We'll let you know what they say.`);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={!!book} onClose={onClose} title="Ask to borrow">
      {!book ? null : trial ? (
        <EmailFirst what="borrow books" />
      ) : (
        <form onSubmit={ask} className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <BookCover title={book.title} author={book.author} coverId={book.coverId} className="w-12 text-[8px]" look={false} />
            <div className="min-w-0">
              <p className="font-semibold">{book.title}</p>
              <p className="text-[14px] text-mute">
                {book.ownerName}&apos;s{book.available ? "" : " · lent out at the moment, so they can say yes when it's back"}
              </p>
            </div>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="font-display text-sm font-bold">A note for {book.ownerName} (optional)</span>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder="I could pick it up on Thursday."
              className="rounded-xl border border-line bg-card px-3 py-2 text-[16px] outline-none focus:border-leaf"
            />
          </label>
          <p className="text-[13.5px] text-mute">There&apos;s no due date. Hand it back whenever you&apos;re done.</p>
          {error ? <Notice>{error}</Notice> : null}
          <Button type="submit" busy={busy} className="w-full">
            Ask {book.ownerName}
          </Button>
        </form>
      )}
    </Sheet>
  );
}
