import { describe, expect, it } from "vitest";
import { canChangeOwner, ownerLabel } from "@/lib/domain/placeOwner";

const names = new Map([
  ["ian", "Ian Batchelor"],
  ["mich", "Michele"],
]);

describe("ownerLabel", () => {
  it("says nothing for everyone's places", () => {
    expect(ownerLabel(null, "ian", names)).toBeNull();
    expect(ownerLabel(undefined, "ian", names)).toBeNull();
  });
  it("says Yours for your own", () => expect(ownerLabel("ian", "ian", names)).toBe("Yours"));
  it("says Only you for your hidden places", () => expect(ownerLabel("ian", "ian", names, true)).toBe("Only you"));
  it("uses someone else's first name", () => expect(ownerLabel("ian", "mich", names)).toBe("Ian's"));
  it("copes with an unknown person", () => expect(ownerLabel("gone", "ian", names)).toBe("Someone else's"));
});

describe("canChangeOwner", () => {
  it("lets anyone at home claim an everyone's place", () => expect(canChangeOwner(null, "mich", "member")).toBe(true));
  it("lets the owner change their own", () => expect(canChangeOwner("mich", "mich", "member")).toBe(true));
  it("stops others", () => expect(canChangeOwner("ian", "mich", "member")).toBe(false));
  it("lets a household owner sort it out", () => expect(canChangeOwner("mich", "ian", "owner")).toBe(true));
  it("never lets family", () => expect(canChangeOwner(null, "molly", "family")).toBe(false));
});
