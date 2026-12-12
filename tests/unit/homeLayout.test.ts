import { describe, expect, it } from "vitest";
import { arrange, EMPTY_LAYOUT, move, readLayout, setHidden, typesFor } from "@/lib/domain/homeLayout";
import type { LocationType } from "@/lib/household";

const kinds: LocationType[] = ["freezer", "fridge", "garage", "bookshelf", "garden"];
const same = (t: LocationType) => t;

describe("home layout", () => {
  it("leaves Home as it was with no choices made", () => {
    expect(arrange(kinds, same, EMPTY_LAYOUT)).toEqual({ shown: kinds, hidden: [] });
  });

  it("puts interests first, then the rest in their usual order", () => {
    expect(arrange(kinds, same, { ...EMPTY_LAYOUT, interests: ["books", "garden"] }).shown).toEqual(["bookshelf", "garden", "freezer", "fridge", "garage"]);
  });

  it("a chosen order beats interests", () => {
    const l = { order: ["garage" as const], hidden: [], interests: ["books" as const] };
    expect(arrange(kinds, same, l).shown).toEqual(["garage", "bookshelf", "freezer", "fridge", "garden"]);
  });

  it("hides kinds without losing them, and shows them again", () => {
    const hidden = setHidden(EMPTY_LAYOUT, "garage", true);
    expect(arrange(kinds, same, hidden)).toEqual({ shown: ["freezer", "fridge", "bookshelf", "garden"], hidden: ["garage"] });
    expect(arrange(kinds, same, setHidden(hidden, "garage", false)).hidden).toEqual([]);
  });

  it("moves a kind up and down", () => {
    const l = move(EMPTY_LAYOUT, kinds, "bookshelf", -1);
    expect(arrange(kinds, same, l).shown).toEqual(["freezer", "fridge", "bookshelf", "garage", "garden"]);
    expect(move(EMPTY_LAYOUT, kinds, "freezer", -1)).toBe(EMPTY_LAYOUT);
  });

  it("reads only what it knows from saved settings", () => {
    expect(readLayout({ order: ["fridge", "spaceship", "fridge"], hidden: "garage", interests: ["books", "yachts"] })).toEqual({ order: ["fridge"], hidden: [], interests: ["books"] });
    expect(readLayout(null)).toEqual(EMPTY_LAYOUT);
  });

  it("maps interests to kinds of place", () => {
    expect(typesFor(["books", "wine"])).toEqual(["bookshelf", "wine"]);
  });
});
