import { describe, expect, it } from "vitest";
import { basketLine } from "@/lib/domain/basket";

describe("basketLine", () => {
  it("puts everything away in one go when each thing has a place", () => {
    expect(basketLine(1, 1)).toMatchObject({ title: "1 thing bought", button: "Put it away" });
    expect(basketLine(3, 3)).toMatchObject({ title: "3 things bought", button: "Put them away" });
  });

  it("says how many still need a place", () => {
    expect(basketLine(3, 2)).toEqual({ title: "3 things bought", button: "Put 2 away", choose: "Pick a place for 1 thing" });
    expect(basketLine(2, 0).choose).toBe("Pick a place for 2 things");
  });
});

import { guessPlace } from "@/lib/domain/haveAlready";

describe("guessPlace", () => {
  const kept = [
    { name: "Chopped tomatoes", locationId: "pantry" },
    { name: "Semi-skimmed milk", locationId: "fridge" },
    { name: "Milk", locationId: "old-fridge" },
  ];
  it("uses the place the same thing was last kept", () => {
    expect(guessPlace("chopped tomatoes", kept, new Set(["pantry", "fridge"]))).toBe("pantry");
  });
  it("prefers an exact name, then a looser match, and skips removed places", () => {
    expect(guessPlace("Milk", kept, new Set(["fridge", "old-fridge"]))).toBe("old-fridge");
    expect(guessPlace("Milk", kept, new Set(["fridge"]))).toBe("fridge");
    expect(guessPlace("Bananas", kept, new Set(["fridge"]))).toBeNull();
  });
});
