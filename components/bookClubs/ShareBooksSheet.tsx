"use client";

import { useEffect, useMemo, useState } from "react";
import { EmailFirst, useIsTrial } from "@/components/account/AddEmail";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { BookCover } from "@/components/books/Book";
import { IconCheck, IconSearch } from "@/components/ui/icons";
import { friendlyError } from "@/lib/supabase/errors";
import { loadMyBooks, loadShared, shareBooks, unshareBooks, type MyBook } from "@/lib/bookClubs";

const fold = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Picks which of your books the club can see: single books, or a whole shelf at once. Nothing is
 * shared until you save, and unticking takes a book off the club's shelf (never off your own).
 */
export function ShareBooksSheet({
  open,
  onClose,
  clubId,
  clubName,
  householdId,
  me,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  clubId: string;
  clubName: string;
  /** Null for someone with no home of their own in the app. */
  householdId: string | null;
  me: string;
  onSaved: (message: string) => void;
}) {
  const trial = useIsTrial();
  const [books, setBooks] = useState<MyBook[] | null>(null);
  const [was, setWas] = useState<Map<string, { sharedBy: string; shareReview: boolean }>>(new Map());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [reviews, setReviews] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setError(null);
    setQuery("");
    /* eslint-enable react-hooks/set-state-in-effect */
    if (!householdId) return setBooks([]);
    let live = true;
    Promise.all([loadMyBooks(householdId, me), loadShared(clubId)])
      .then(([b, s]) => {
        if (!live) return;
        const ids = new Set(b.map((x) => x.id));
        const mine = new Map([...s].filter(([id]) => ids.has(id)));
        setBooks(b);
        setWas(mine);
        setPicked(new Set(mine.keys()));
        setReviews([...mine.values()].some((v) => v.sharedBy === me && v.shareReview));
      })
      .catch((e) => live && setError(friendlyError(e)));
    return () => {
      live = false;
    };
  }, [open, householdId, clubId, me]);

  const shown = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return (books ?? []).filter((b) => words.every((w) => fold(`${b.title} ${b.author ?? ""}`).includes(w)));
  }, [books, query]);

  const shelves = useMemo(() => {
    const m = new Map<string, MyBook[]>();
    for (const b of shown) m.set(b.shelf, [...(m.get(b.shelf) ?? []), b]);
    return [...m.entries()];
  }, [shown]);

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const setShelf = (list: MyBook[], on: boolean) =>
    setPicked((p) => {
      const n = new Set(p);
      for (const b of list) {
        if (on) n.add(b.id);
        else n.delete(b.id);
      }
      return n;
    });

  const add = [...picked].filter((id) => !was.has(id));
  const drop = [...was.keys()].filter((id) => !picked.has(id));
  const reviewChanged = [...picked].filter((id) => was.get(id)?.sharedBy === me && was.get(id)?.shareReview !== reviews);
  const changed = add.length + drop.length + reviewChanged.length > 0;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await unshareBooks(clubId, drop);
      await shareBooks(clubId, [...add, ...reviewChanged], reviews);
      const parts = [
        add.length ? `${add.length === 1 ? "1 book" : `${add.length} books`} shared with ${clubName}` : null,
        drop.length ? `${drop.length === 1 ? "1 book" : `${drop.length} books`} taken off its shelf` : null,
      ].filter(Boolean);
      onSaved(parts.length ? parts.join(", ") + "." : "Saved.");
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Share your books" side>
      {trial ? (
        <EmailFirst what="share your books with a Book Club" />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-[15px] text-mute">
            Tick the books {clubName} can see. Members see the title, author, cover, genre, your first name and whether it&apos;s in. Never
            which shelf it&apos;s on, your notes or anything else at home.
          </p>
          {error ? <Notice>{error}</Notice> : null}
          {!books ? (
            <div className="h-40 animate-pulse rounded-2xl bg-sunk" aria-busy="true" />
          ) : books.length === 0 ? (
            <Notice tone="info">
              {householdId
                ? "There are no books on your bookshelves yet. Add some to a bookshelf, then share them here."
                : "Make a home in the app and add a bookshelf, then you can share books here."}
            </Notice>
          ) : (
            <>
              <label className="flex min-h-12 items-center gap-2 rounded-xl border border-line bg-card px-3">
                <IconSearch className="size-5 text-mute" />
                <span className="sr-only">Find a book</span>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find a book"
                  className="min-w-0 flex-1 bg-transparent py-2 outline-none"
                  type="search"
                />
              </label>
              <label className="flex items-start gap-3 rounded-2xl bg-sunk p-3 text-[14.5px]">
                <input type="checkbox" checked={reviews} onChange={(e) => setReviews(e.target.checked)} className="mt-1 size-5 accent-[var(--color-go)]" />
                <span>
                  <span className="block font-semibold">Show my star ratings and reviews</span>
                  <span className="block text-mute">Off unless you tick it. Applies to the books you share here.</span>
                </span>
              </label>
              {shelves.map(([shelf, list]) => {
                const all = list.every((b) => picked.has(b.id));
                return (
                  <section key={shelf} className="flex flex-col gap-2" aria-label={shelf}>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="min-w-0 truncate font-display text-sm font-bold">
                        {shelf} · {list.length}
                      </h3>
                      <Button variant="quiet" onClick={() => setShelf(list, !all)} className="min-h-10 shrink-0 px-2 text-[14px]">
                        {all ? "Untick all" : "Share the whole shelf"}
                      </Button>
                    </div>
                    <ul className="overflow-hidden rounded-2xl border border-line bg-card">
                      {list.map((b) => {
                        const on = picked.has(b.id);
                        const other = was.get(b.id)?.sharedBy && was.get(b.id)?.sharedBy !== me;
                        return (
                          <li key={b.id} className="border-b border-line last:border-b-0">
                            <button
                              type="button"
                              onClick={() => toggle(b.id)}
                              aria-pressed={on}
                              className="flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left"
                            >
                              <BookCover title={b.title} author={b.author} coverId={b.coverId} className="w-9 text-[7px]" look={false} />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-semibold">{b.title}</span>
                                <span className="block truncate text-[13px] text-mute">
                                  {[b.author, b.lent ? "Lent out" : null, other ? "Shared by someone at home" : null].filter(Boolean).join(" · ")}
                                </span>
                              </span>
                              <span
                                className={`grid size-7 shrink-0 place-items-center rounded-full border ${on ? "border-go bg-go text-on-go" : "border-line bg-card"}`}
                                aria-hidden="true"
                              >
                                {on ? <IconCheck className="size-4" /> : null}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
              {shown.length === 0 ? <p className="text-mute">No books match.</p> : null}
              <div className="sticky bottom-0 -mx-1 bg-bg/95 px-1 py-2 backdrop-blur">
                <Button onClick={save} busy={busy} disabled={!changed} className="w-full">
                  {picked.size === 0 ? "Save: share nothing" : `Save: share ${picked.size === 1 ? "1 book" : `${picked.size} books`}`}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
