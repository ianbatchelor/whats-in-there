import { describe, expect, it } from "vitest";
import { mayShowTip, readTipDay } from "@/lib/domain/tips";

describe("one tip a day", () => {
  it("shows the first tip of the day and holds the rest back", () => {
    expect(mayShowTip("home", [], null, "2026-12-21")).toBe(true);
    const shown = { day: "2026-12-21", id: "home" };
    expect(mayShowTip("home", [], shown, "2026-12-21")).toBe(true);
    expect(mayShowTip("place", [], shown, "2026-12-21")).toBe(false);
    expect(mayShowTip("place", [], shown, "2026-12-22")).toBe(true);
  });
  it("never shows a closed tip", () => {
    expect(mayShowTip("home", ["home"], null, "2026-12-21")).toBe(false);
  });
  it("reads what was saved, or nothing", () => {
    expect(readTipDay('{"day":"2026-12-21","id":"home"}')).toEqual({ day: "2026-12-21", id: "home" });
    expect(readTipDay("oops")).toBeNull();
  });
});
