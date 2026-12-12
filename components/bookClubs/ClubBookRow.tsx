import { ordinal, type ClubBook } from "@/lib/domain/bookClubs";
import { Button } from "@/components/ui/Button";
import { BookCover } from "@/components/books/Book";
import { Stars } from "@/components/stock/WineNotes";

/** One book on a club's shelf: cover, title, author, whose it is, whether it's in, and a shared review. */
export function ClubBookRow({
  book,
  mine,
  busy = false,
  onAsk,
  onWithdraw,
  onGiveBack,
  alsoWith = [],
}: {
  book: ClubBook;
  /** First names of others in the club with a copy too. */
  alsoWith?: string[];
  mine: boolean;
  busy?: boolean;
  onAsk?: () => void;
  onWithdraw?: () => void;
  onGiveBack?: () => void;
}) {
  return (
    <li className="rise flex gap-3 rounded-[var(--radius-card)] border border-line bg-card p-3 shadow-[var(--shadow-card)]">
      <BookCover title={book.title} author={book.author} coverId={book.coverId} className="w-[52px] self-start text-[9px]" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-semibold leading-snug">{book.title}</span>
        {book.author ? <span className="text-[14px] leading-snug text-mute">{book.author}</span> : null}
        <span className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[12.5px]">
          <span className="rounded-full bg-plum-bg px-2 py-0.5 font-semibold text-plum">{mine ? "Yours" : `${book.ownerName}'s`}</span>
          {book.withMe ? (
            <span className="rounded-full bg-check px-2 py-0.5 font-semibold text-[#7a5508]">With you</span>
          ) : (
            <span className={`rounded-full px-2 py-0.5 font-semibold ${book.available ? "bg-ok-bg text-ok" : "bg-sunk text-mute"}`}>
              {book.available ? "Available" : "Lent out"}
            </span>
          )}
          {book.waiting > 0 && !book.myPlace ? (
            <span className="rounded-full bg-sunk px-2 py-0.5 text-fg/80">{book.waiting} waiting</span>
          ) : null}
          {book.genre ? <span className="rounded-full bg-sunk px-2 py-0.5 text-fg/80">{book.genre}</span> : null}
        </span>
        {book.rating ? (
          <span className="flex items-center gap-1.5 pt-0.5">
            <Stars n={book.rating} />
          </span>
        ) : null}
        {book.review ? (
          <p className="line-clamp-4 text-[13.5px] leading-snug text-fg/85">
            “{book.review}” <span className="text-mute">· {mine ? "you" : book.ownerName}</span>
          </p>
        ) : null}
        {alsoWith.length ? (
          <span className="text-[13px] text-mute">
            {alsoWith.join(" and ")} {alsoWith.length === 1 ? "has" : "have"} a copy too
          </span>
        ) : null}
        {!mine ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {book.withMe && onGiveBack ? (
              <Button variant="ghost" onClick={onGiveBack} busy={busy} className="min-h-10 px-4 text-[14px]">
                Given back
              </Button>
            ) : book.myStatus === "asked" ? (
              <>
                <span className="text-[13.5px] font-semibold text-leaf">
                  {book.myPlace && (book.myPlace > 1 || !book.available)
                    ? `You're ${ordinal(book.myPlace)} in line`
                    : `You've asked ${book.ownerName}`}
                </span>
                {onWithdraw ? (
                  <Button variant="quiet" onClick={onWithdraw} busy={busy} className="min-h-10 px-1 text-[14px]">
                    Withdraw
                  </Button>
                ) : null}
              </>
            ) : book.myStatus === "yes" ? null : onAsk ? (
              <Button variant="ghost" onClick={onAsk} className="min-h-10 px-4 text-[14px]">
                {book.available && book.waiting === 0 ? "Ask to borrow" : "Join the waiting list"}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
