import { describe, expect, it } from "vitest";
import { itemKind } from "@/lib/domain/itemKind";

describe("itemKind pictures", () => {
  it("shows cooked dishes as a tub of food, not raw meat", () => {
    expect(itemKind("Chicken curry")).toBe("tin");
    expect(itemKind("Beef stew")).toBe("tin");
    expect(itemKind("Leg of lamb")).toBe("meat");
  });
  it("keeps the bag-of-peas picture for frozen veg", () => {
    expect(itemKind("Garden peas")).toBe("frozen");
    expect(itemKind("Frozen sweetcorn")).toBe("frozen");
    expect(itemKind("Vanilla ice cream")).toBe("dairy");
  });
  it("finds berries inside longer names", () => {
    expect(itemKind("Blackberries")).toBe("veg");
    expect(itemKind("Gooseberry")).toBe("veg");
  });
  it("still keeps mince pies as baking", () => {
    expect(itemKind("Mince pies")).toBe("bakery");
  });
});

describe("bedding", () => {
  it("doesn't show a duvet as a coat", () => {
    expect(itemKind("Spare duvet")).toBe("thing");
    expect(itemKind("Winter coat")).toBe("clothes");
  });
});
