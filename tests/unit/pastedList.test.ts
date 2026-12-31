import { describe, expect, it } from "vitest";
import { hasCommas, isPastedList, parsePastedList, tidyAisle } from "@/lib/domain/pastedList";

const chatbotList = `PESCATARIAN SHOPPING LIST 🛒

FISH & SEAFOOD
• Salmon and smoked salmon
• Sea bass
• Cod

DAIRY & EGGS
• Free-range eggs
• Greek yoghurt
• Cheddar, parmesan

FRUIT & VEG 🥦
• Spinach
• Lemons`;

describe("parsePastedList", () => {
  it("splits a chatbot list into things under their aisles, leaving the title out", () => {
    expect(parsePastedList(chatbotList)).toEqual([
      { text: "Salmon and smoked salmon", aisle: "Fish & seafood" },
      { text: "Sea bass", aisle: "Fish & seafood" },
      { text: "Cod", aisle: "Fish & seafood" },
      { text: "Free-range eggs", aisle: "Dairy & eggs" },
      { text: "Greek yoghurt", aisle: "Dairy & eggs" },
      { text: "Cheddar, parmesan", aisle: "Dairy & eggs" },
      { text: "Spinach", aisle: "Fruit & veg" },
      { text: "Lemons", aisle: "Fruit & veg" },
    ]);
  });

  it("splits a list the add box already squashed onto one line", () => {
    const flat = "PESCATARIAN SHOPPING LIST 🛒  FISH & SEAFOOD • Salmon and smoked salmon • Sea bass • Cod";
    expect(parsePastedList(flat).map((l) => l.text)).toEqual(["Salmon and smoked salmon", "Sea bass", "Cod"]);
  });

  it("reads plain lines from Notes as one thing each, with no aisles", () => {
    expect(parsePastedList("Milk\nEggs\n\nBin bags\nPG TIPS\nBBQ sauce")).toEqual([
      { text: "Milk", aisle: null },
      { text: "Eggs", aisle: null },
      { text: "Bin bags", aisle: null },
      { text: "PG TIPS", aisle: null },
      { text: "BBQ sauce", aisle: null },
    ]);
  });

  it("drops numbers, dashes, checkboxes, ticks and trailing commas", () => {
    const text = "1. Milk\n2) Bread,\n- Butter\n* Jam\n[ ] Tea\n[x] Coffee\n☐ Sugar\n✅ Flour.";
    expect(parsePastedList(text).map((l) => l.text)).toEqual(["Milk", "Bread", "Butter", "Jam", "Tea", "Coffee", "Sugar", "Flour"]);
  });

  it("keeps quantities as written", () => {
    expect(parsePastedList("- 2 x milk\n- 500g mince").map((l) => l.text)).toEqual(["2 x milk", "500g mince"]);
  });

  it("uses headings ending in a colon, and markdown headings", () => {
    const text = "Weekly shop\nVeg:\nCarrots\nOnions\n## Bakery\n- Bread\n**Frozen**\n- Peas";
    expect(parsePastedList(text)).toEqual([
      { text: "Carrots", aisle: "Veg" },
      { text: "Onions", aisle: "Veg" },
      { text: "Bread", aisle: "Bakery" },
      { text: "Peas", aisle: "Frozen" },
    ]);
  });

  it("treats a lone first line over bullets as the title", () => {
    expect(parsePastedList("Christmas food\n• Turkey\n• Sprouts\n• Cranberry sauce")).toEqual([
      { text: "Turkey", aisle: null },
      { text: "Sprouts", aisle: null },
      { text: "Cranberry sauce", aisle: null },
    ]);
  });

  it("leaves repeats out", () => {
    expect(parsePastedList("Milk\nmilk\nEggs").map((l) => l.text)).toEqual(["Milk", "Eggs"]);
  });

  it("splits at commas only when asked, and keeps brackets together", () => {
    const text = "Milk, eggs, bread\nCheese (cheddar, brie)";
    expect(parsePastedList(text).map((l) => l.text)).toEqual(["Milk, eggs, bread", "Cheese (cheddar, brie)"]);
    expect(parsePastedList(text, { commas: true }).map((l) => l.text)).toEqual(["Milk", "Eggs", "Bread", "Cheese (cheddar, brie)"]);
  });

  it("cuts very long lines to what the list can hold", () => {
    const [line] = parsePastedList(`- ${"a".repeat(300)}\n- b`, { maxLength: 120 });
    expect(line!.text).toHaveLength(120);
  });
});

describe("isPastedList", () => {
  it.each([
    [chatbotList, true],
    ["Milk\nEggs", true],
    ["milk, eggs, bread, bin bags", true],
    ["Milk", false],
    ["Salmon, smoked", false],
    ["Fish and chips", false],
  ])("%j → %s", (text, expected) => {
    expect(isPastedList(text)).toBe(expected);
  });
});

describe("hasCommas / tidyAisle", () => {
  it("offers comma splitting only when a line has one", () => {
    expect(hasCommas(chatbotList)).toBe(true);
    expect(hasCommas("Milk\nEggs")).toBe(false);
  });
  it("tidies shouted headings", () => {
    expect(tidyAisle("FISH & SEAFOOD:")).toBe("Fish & seafood");
    expect(tidyAisle("Fruit & Veg")).toBe("Fruit & Veg");
  });
});

describe("titles", () => {
  it("keeps a plain first line that only sounds like a title", () => {
    expect(parsePastedList("Shopping bags\nMilk").map((l) => l.text)).toEqual(["Shopping bags", "Milk"]);
  });
  it("reads emoji-led lines as things, and emoji-led capitals as headings", () => {
    expect(parsePastedList("🐟 FISH\n🐟 Cod\n🐟 Haddock\n🥛 DAIRY\n🥛 Milk")).toEqual([
      { text: "Cod", aisle: "Fish" },
      { text: "Haddock", aisle: "Fish" },
      { text: "Milk", aisle: "Dairy" },
    ]);
  });
});
