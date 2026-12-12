import { describe, expect, it } from "vitest";
import { hasTypedTick, photoPages, searchTerms, storeById } from "@/lib/domain/supermarkets";

describe("searchTerms", () => {
  it.each([
    ["Turkey", ["Turkey"]],
    ["Sprouts, parmesan", ["Sprouts", "parmesan"]],
    ["Gravy/stock/bisto", ["Gravy", "stock", "bisto"]],
    ["Parsley stuffing - breadcrumbs , egg✅", ["Parsley stuffing", "breadcrumbs", "egg"]],
    ["Bread sauce✅", ["Bread sauce"]],
    ["Christmas pudding ✅", ["Christmas pudding"]],
    ["Meat?", ["Meat"]],
    ["Ham? Adam", ["Ham"]],
    ["4 boxes of chateau bauduc", ["chateau bauduc"]],
    ["6 Bottles of Chardonnay", ["Chardonnay"]],
    ["Bottle of Baileys", ["Baileys"]],
    ["Coke Zero for Angus", ["Coke Zero"]],
    ["Fish and chips", ["Fish and chips"]],
    ["M&S trifle", ["M&S trifle"]],
    ["2 x double cream", ["double cream"]],
    ["?", ["?"]],
  ])("%s", (text, terms) => {
    expect(searchTerms(text)).toEqual(terms);
  });
});

describe("hasTypedTick", () => {
  it("spots a tick typed into the words", () => {
    expect(hasTypedTick("Crackers✅")).toBe(true);
    expect(hasTypedTick("Crackers")).toBe(false);
  });
});

describe("storeById", () => {
  it("builds search links that open each shop on the results", () => {
    expect(storeById("sainsburys").search("double cream")).toBe("https://www.sainsburys.co.uk/gol-ui/SearchResults/double%20cream");
    expect(storeById("tesco").search("pigs in blankets")).toBe("https://www.tesco.com/shop/en-GB/search?query=pigs%20in%20blankets");
    expect(storeById("nope").id).toBe("sainsburys");
  });
});

describe("photoPages", () => {
  it("splits a long list into pages and drops typed ticks", () => {
    const pages = photoPages(["A✅", "B", "C"], 2);
    expect(pages).toEqual([["A", "B"], ["C"]]);
  });
});
