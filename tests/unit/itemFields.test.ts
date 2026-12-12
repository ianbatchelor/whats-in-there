import { describe, expect, it } from "vitest";
import { fieldPlaceType, fieldsFor, shows } from "@/lib/domain/itemFields";
import { PLACE_TYPES } from "@/components/home/placeTypes";

describe("fieldsFor", () => {
  it("never offers food fields for a book", () => {
    const f = fieldsFor("bookshelf");
    expect(f.kind).toBe("book");
    for (const k of ["useBy", "bestBefore", "frozenOn", "packSize"] as const) expect(shows(f, k)).toBe(false);
    expect(f.labels.brand).toBe("Author");
    expect(f.labels.section).toBe("Genre");
    expect(f.units).toEqual(["item"]);
  });

  it("asks for the frozen date only in freezers", () => {
    for (const t of PLACE_TYPES) expect(shows(fieldsFor(t.value), "frozenOn")).toBe(t.value === "freezer");
  });

  it("keeps food dates to food places, medicine and general places", () => {
    const dated = PLACE_TYPES.filter((t) => shows(fieldsFor(t.value), "useBy") || shows(fieldsFor(t.value), "bestBefore")).map((t) => t.value);
    expect(dated.sort()).toEqual(["cupboard", "freezer", "fridge", "medicine", "other", "pantry"]);
  });

  it("gives every place type a profile", () => {
    for (const t of PLACE_TYPES) expect(fieldsFor(t.value).nameLabel).toBeTruthy();
  });

  it("still shows a detail the thing already has, so an edit never drops it", () => {
    const f = fieldsFor("bookshelf", { bestBeforeDate: "2027-01-01", weightValue: 400, unit: "g" });
    expect(shows(f, "bestBefore")).toBe(true);
    expect(shows(f, "packSize")).toBe(true);
    expect(shows(f, "useBy")).toBe(false);
    expect(f.units).toContain("g");
  });
});

describe("fieldPlaceType", () => {
  const byId = new Map([
    ["shelf", { type: "bookshelf" as const, parentId: null }],
    ["top", { type: "box" as const, parentId: "shelf" }],
    ["tins", { type: "pantry" as const, parentId: "shelf" }],
  ]);
  it("lets a plain box take after the place it's in", () => {
    expect(fieldPlaceType("top", byId)).toBe("bookshelf");
  });
  it("keeps a box's own kind when it was given one", () => {
    expect(fieldPlaceType("tins", byId)).toBe("pantry");
  });
});
