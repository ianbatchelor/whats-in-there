import { describe, expect, it } from "vitest";
import { joinedHref, requestSentence, sentNote } from "@/lib/domain/joinRequests";

describe("asking people you know to join", () => {
  it("goes to the right page after saying yes", () => {
    expect(joinedHref("wish_list", "a")).toBe("/gift-list/?id=a");
    expect(joinedHref("place", "b")).toBe("/place/?id=b");
    expect(joinedHref("list", "c")).toBe("/my-list/?id=c");
    expect(joinedHref("club", "d")).toBe("/book-club/?id=d");
  });

  it("says who's asking, by first name", () => {
    expect(requestSentence("Ian Batchelor", "the Garage freezer")).toBe("Ian would like to share the Garage freezer with you.");
  });

  it("says who was asked", () => {
    expect(sentNote(["Carol"])).toMatch(/^Request sent to Carol\./);
    expect(sentNote(["Carol", "Molly Batchelor"])).toMatch(/Carol and Molly\./);
    expect(sentNote(["A", "B", "C"])).toMatch(/A, B and C\./);
  });
});
