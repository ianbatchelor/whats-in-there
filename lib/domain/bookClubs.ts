/** Book Clubs: small private groups who share the books on their shelves. */

export type BookClub = {
  id: string;
  name: string;
  isOrganiser: boolean;
  people: number;
  /** Books on the club's shelf. */
  books: number;
  /** How many of those you shared. */
  mine: number;
  joinedAt: string;
};

export type ClubPerson = { userId: string; name: string; isOrganiser: boolean; books: number; joinedAt: string };

export type ClubBook = {
  itemId: string;
  title: string;
  author: string | null;
  genre: string | null;
  isbn: string | null;
  coverId: number | null;
  sharedBy: string;
  ownerName: string;
  /** False while it's lent out. */
  available: boolean;
  /** Only when the person who shared it chose to show them. */
  rating: number | null;
  review: string | null;
  sharedAt: string;
  /** Your own open request for it, if any: asked, or yes (you have it or it's on its way). */
  myRequest: string | null;
  myStatus: "asked" | "yes" | null;
  /** It's lent to you right now. */
  withMe: boolean;
  /** Your place in the queue (1 = next), while you've asked. */
  myPlace: number | null;
  /** How many people are waiting for it. */
  waiting: number;
};

export type LoanStatus = "asked" | "yes" | "no" | "cancelled" | "returned";

/** A request or loan you're part of: for a book of yours ("owner") or one you asked for ("borrower"). */
export type Loan = {
  id: string;
  clubId: string;
  clubName: string;
  itemId: string;
  title: string;
  author: string | null;
  coverId: number | null;
  side: "owner" | "borrower";
  /** The other person's first name. */
  otherName: string;
  message: string | null;
  status: LoanStatus;
  createdAt: string;
  answeredAt: string | null;
  returnedAt: string | null;
  lentOn: string | null;
  /** The borrower has said it's back; the owner's side still has to confirm. */
  givenBackAt: string | null;
  /** For a request: its place in the queue for the book (1 = next). */
  placeInLine: number | null;
  /** The book is lent out right now. */
  bookOut: boolean;
};

/** "1st", "2nd", "3rd", "11th". */
export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

/** A book in one of your clubs, for Book Wish Lists. */
export type CatalogueBook = { clubId: string; clubName: string; itemId: string; title: string; author: string | null; isbn: string | null; ownerName: string; available: boolean };

const firstName = (n: string) => n.trim().split(/\s+/)[0] || n;

/** "Priya has it in Thursday readers", or "Priya and Tom have it", from the club books that match. */
export function clubHasLine(found: CatalogueBook[]): string | null {
  if (found.length === 0) return null;
  const names = [...new Set(found.map((f) => firstName(f.ownerName)))];
  const clubs = [...new Set(found.map((f) => f.clubName))];
  const who = names.length === 1 ? `${names[0]} has` : names.length === 2 ? `${names[0]} and ${names[1]} have` : `${names[0]} and ${names.length - 1} others have`;
  return clubs.length === 1 ? `${who} it in ${clubs[0]}` : `${who} it in your Book Clubs`;
}

/** The loans worth showing, in the order they matter: requests to answer, books you have, books out, your asks, then recent history. */
export function sortLoans(loans: Loan[]): { toAnswer: Loan[]; borrowed: Loan[]; lentOut: Loan[]; asked: Loan[]; done: Loan[] } {
  return {
    toAnswer: loans.filter((l) => l.side === "owner" && l.status === "asked"),
    borrowed: loans.filter((l) => l.side === "borrower" && l.status === "yes"),
    lentOut: loans.filter((l) => l.side === "owner" && l.status === "yes").sort((a, b) => Number(!!b.givenBackAt) - Number(!!a.givenBackAt)),
    asked: loans.filter((l) => l.side === "borrower" && l.status === "asked"),
    done: loans.filter((l) => l.status === "no" || l.status === "returned"),
  };
}

/** "since 3 Dec", or "for over a month" once it's been 30 days. No due dates. */
export function loanSince(lentOn: string | null, today: Date = new Date()): string {
  if (!lentOn) return "";
  const since = new Date(`${lentOn}T12:00:00`);
  const days = Math.floor((today.getTime() - since.getTime()) / 86_400_000);
  if (days >= 30) return "for over a month";
  if (days <= 0) return "since today";
  return `since ${since.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

export const MAX_CLUB_PEOPLE = 50;

/** A Book Club's invitation link: /join-club/?t=<token>. */
export function clubJoinUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}/join-club/?t=${encodeURIComponent(token)}`;
}

/** The message that goes with the link. */
export function clubJoinMessage(name: string, url: string): string {
  return `Join our Book Club, "${name}", on See What's in Here. We each pick books from our shelves to share, and you can see who has what: ${url}`;
}

export type ShelfFilter = { query: string; owner: string | null; availableOnly: boolean; genre: string | null };

export const NO_FILTER: ShelfFilter = { query: "", owner: null, availableOnly: false, genre: null };

const fold = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** The books that match a search (title, author or genre), an owner, a genre and "available now". */
export function filterShelf(books: ClubBook[], f: ShelfFilter): ClubBook[] {
  const words = fold(f.query).split(/\s+/).filter(Boolean);
  return books.filter((b) => {
    if (f.owner && b.sharedBy !== f.owner) return false;
    if (f.availableOnly && !b.available) return false;
    if (f.genre && fold(b.genre ?? "") !== fold(f.genre)) return false;
    if (!words.length) return true;
    const hay = fold(`${b.title} ${b.author ?? ""} ${b.genre ?? ""}`);
    return words.every((w) => hay.includes(w));
  });
}

/** Genres on the shelf, most common first, written the way most people wrote them. */
export function shelfGenres(books: ClubBook[]): string[] {
  const seen = new Map<string, { label: string; n: number }>();
  for (const b of books) {
    const g = b.genre?.trim();
    if (!g) continue;
    const k = fold(g);
    const e = seen.get(k);
    if (e) e.n += 1;
    else seen.set(k, { label: g, n: 1 });
  }
  return [...seen.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).map((e) => e.label);
}

/** "3 people · 24 books" */
export function clubLine(c: Pick<BookClub, "people" | "books">): string {
  const people = c.people === 1 ? "Just you so far" : `${c.people} people`;
  const books = c.books === 0 ? "no books yet" : c.books === 1 ? "1 book" : `${c.books} books`;
  return `${people} · ${books}`;
}
