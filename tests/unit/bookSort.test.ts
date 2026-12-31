import { describe, expect, it } from "vitest";
import { letterSections, sortBooks } from "@/lib/domain/bookSort";

const b = (productName: string, brand: string | null, addedAt = "2026-01-01") => ({ productName, brand, addedAt });

describe("sortBooks", () => {
  const shelf = [b("Wolf Hall", "Hilary Mantel", "2026-03-01"), b("The Road", "Cormac McCarthy", "2026-05-01"), b("Atlas", null, "2026-01-01"), b("Atonement", "Ian McEwan", "2026-02-01")];

  it("sorts by author's surname, books with no author last", () => {
    expect(sortBooks(shelf, "author").map((x) => x.productName)).toEqual(["Wolf Hall", "The Road", "Atonement", "Atlas"]);
  });
  it("sorts by title without a leading The", () => {
    expect(sortBooks(shelf, "title").map((x) => x.productName)).toEqual(["Atlas", "Atonement", "The Road", "Wolf Hall"]);
  });
  it("sorts newest first", () => {
    expect(sortBooks(shelf, "newest").map((x) => x.productName)).toEqual(["The Road", "Wolf Hall", "Atonement", "Atlas"]);
  });
  it("groups under the surname's first letter", () => {
    const s = letterSections(sortBooks(shelf, "author"), "author");
    expect(s.map((x) => [x.category, x.items.length])).toEqual([["M", 3], ["No author", 1]]);
  });
  it("puts titles starting with a number under #", () => {
    expect(letterSections([b("1984", "George Orwell")], "title")[0]!.category).toBe("#");
  });
});
