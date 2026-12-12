import { describe, expect, it } from "vitest";
import { NO_FILTER, clubJoinUrl, clubLine, filterShelf, shelfGenres, type ClubBook } from "@/lib/domain/bookClubs";

const book = (over: Partial<ClubBook>): ClubBook => ({
  itemId: over.title ?? "x",
  title: "Untitled",
  author: null,
  genre: null,
  isbn: null,
  coverId: null,
  sharedBy: "bea",
  ownerName: "Bea",
  available: true,
  rating: null,
  review: null,
  sharedAt: "2026-12-12T08:00:00Z",
  ...over,
});

const shelf = [
  book({ title: "Middlemarch", author: "George Eliot", genre: "Classic" }),
  book({ title: "Émile", author: "Rousseau", genre: "classic", sharedBy: "cal", ownerName: "Cal", available: false }),
  book({ title: "Dune", author: "Frank Herbert", genre: "Science fiction", sharedBy: "cal", ownerName: "Cal" }),
];

describe("Book Club shelf", () => {
  it("makes the invitation link", () => {
    expect(clubJoinUrl("https://seewhatsinhere.com/", "abc_123")).toBe("https://seewhatsinhere.com/join-club/?t=abc_123");
  });

  it("searches title, author and genre, ignoring accents and case", () => {
    expect(filterShelf(shelf, { ...NO_FILTER, query: "emile" }).map((b) => b.title)).toEqual(["Émile"]);
    expect(filterShelf(shelf, { ...NO_FILTER, query: "eliot" }).map((b) => b.title)).toEqual(["Middlemarch"]);
    expect(filterShelf(shelf, { ...NO_FILTER, query: "science herbert" }).map((b) => b.title)).toEqual(["Dune"]);
  });

  it("filters by owner, availability and genre", () => {
    expect(filterShelf(shelf, { ...NO_FILTER, owner: "cal" })).toHaveLength(2);
    expect(filterShelf(shelf, { ...NO_FILTER, owner: "cal", availableOnly: true }).map((b) => b.title)).toEqual(["Dune"]);
    expect(filterShelf(shelf, { ...NO_FILTER, genre: "Classic" })).toHaveLength(2);
  });

  it("lists genres once each, most common first", () => {
    expect(shelfGenres(shelf)).toEqual(["Classic", "Science fiction"]);
  });

  it("says how many people and books", () => {
    expect(clubLine({ people: 1, books: 0 })).toBe("Just you so far · no books yet");
    expect(clubLine({ people: 3, books: 1 })).toBe("3 people · 1 book");
  });
});
