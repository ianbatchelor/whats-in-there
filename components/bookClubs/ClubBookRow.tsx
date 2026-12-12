import type { ClubBook } from "@/lib/domain/bookClubs";
import { BookCover } from "@/components/books/Book";
import { Stars } from "@/components/stock/WineNotes";

/** One book on a club's shelf: cover, title, author, whose it is, whether it's in, and a shared review. */
export function ClubBookRow({ book, mine }: { book: ClubBook; mine: boolean }) {
  return (
    <li className="rise flex gap-3 rounded-[var(--radius-card)] border border-line bg-card p-3 shadow-[var(--shadow-card)]">
      <BookCover title={book.title} author={book.author} coverId={book.coverId} className="w-[52px] self-start text-[9px]" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-semibold leading-snug">{book.title}</span>
        {book.author ? <span className="text-[14px] leading-snug text-mute">{book.author}</span> : null}
        <span className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[12.5px]">
          <span className="rounded-full bg-plum-bg px-2 py-0.5 font-semibold text-plum">{mine ? "Yours" : `${book.ownerName}'s`}</span>
          <span className={`rounded-full px-2 py-0.5 font-semibold ${book.available ? "bg-ok-bg text-ok" : "bg-sunk text-mute"}`}>
            {book.available ? "Available" : "Lent out"}
          </span>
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
      </div>
    </li>
  );
}
