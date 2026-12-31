import { describe, expect, it } from "vitest";
import { checkDetails, cleanIsbn, fromRow, readingLine, toRow, withReading } from "@/lib/domain/itemDetails";

describe("item details", () => {
  it("round-trips through the database's names, leaving out empty values", () => {
    const row = toRow({ isbn: "9780261102217", coverId: 42, reading: "finished", rating: 4, readAgain: "yes", review: "  Lovely  ", startedOn: "2026-01-01", finishedOn: "2026-02-01" });
    expect(row).toEqual({ isbn: "9780261102217", cover_id: 42, reading: "finished", rating: 4, read_again: "yes", review: "Lovely", started_on: "2026-01-01", finished_on: "2026-02-01" });
    expect(fromRow(row)).toMatchObject({ coverId: 42, readAgain: "yes", review: "Lovely" });
    expect(toRow({ review: "   ", reading: undefined })).toEqual({});
  });

  it("ignores anything unexpected from the database", () => {
    expect(fromRow({ rating: 9, reading: "skimmed", started_on: "soon", other: 1 })).toEqual({});
    expect(fromRow({ rating: "4" })).toEqual({ rating: 4 });
    expect(fromRow({ rating: "9" })).toEqual({});
    expect(fromRow(null)).toEqual({});
  });

  it("tidies ISBNs and refuses ones that aren't", () => {
    expect(cleanIsbn("978-0-261-10221-7")).toBe("9780261102217");
    expect(cleanIsbn("0 261 10221 x")).toBe("026110221X");
    expect(cleanIsbn("12345")).toBeNull();
    expect(checkDetails({ isbn: "12345" })).toMatch(/ISBN/);
    expect(checkDetails({ startedOn: "2026-02-01", finishedOn: "2026-01-01" })).toMatch(/before/);
  });

  it("fills in today when a book is started or finished, without overwriting dates", () => {
    expect(withReading({}, "reading", "2026-12-12")).toEqual({ reading: "reading", startedOn: "2026-12-12" });
    expect(withReading({ startedOn: "2026-11-01" }, "finished", "2026-12-12")).toEqual({ reading: "finished", startedOn: "2026-11-01", finishedOn: "2026-12-12" });
    expect(withReading({ finishedOn: "2026-01-01" }, "unread", "2026-12-12")).toEqual({ reading: "unread", finishedOn: "2026-01-01" });
  });

  it("describes reading and stars in one line", () => {
    expect(readingLine({ reading: "finished", rating: 4 })).toBe("Finished · ★★★★☆");
    expect(readingLine({})).toBeNull();
  });
});
