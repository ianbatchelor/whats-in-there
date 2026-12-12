/** Whose a place is, in words: "Only you", "Yours", "Ian's", or null when it's everyone's at home. */
export function ownerLabel(ownerId: string | null | undefined, me: string, names: Map<string, string>, onlyOwner = false): string | null {
  if (!ownerId) return null;
  if (ownerId === me) return onlyOwner ? "Only you" : "Yours";
  const first = (names.get(ownerId) ?? "").trim().split(/\s+/)[0];
  return first ? `${first}'s` : "Someone else's";
}

/**
 * Who may change whose a place is: anyone at home while it's everyone's, then only its owner or one
 * of the household's owners. Family (presents only) never can.
 */
export function canChangeOwner(ownerId: string | null | undefined, me: string, myRole: string | undefined): boolean {
  if (!myRole || myRole === "family") return false;
  return !ownerId || ownerId === me || myRole === "owner";
}
