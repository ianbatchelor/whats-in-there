/** True when a display name is just the start of the person's email address (the default before they chose one). */
export function looksLikeEmailName(name: string, email: string | null | undefined): boolean {
  if (!email) return false;
  return name.trim().toLowerCase() === email.split("@")[0]!.toLowerCase();
}

/** "who has" for one person, "who have" for more. */
export function whoHave(count: number): string {
  return count === 1 ? "who has" : "who have";
}

/**
 * The start of an email address made to look like a name, for the first-run form: "nina" -> "Nina",
 * "ian.batchelor" -> "Ian Batchelor". Digits are dropped ("sam1987" -> "Sam"); anything else is left alone.
 */
export function tidyEmailName(name: string): string {
  const words = name
    .replace(/[0-9]+/g, " ")
    .split(/[._\-+\s]+/)
    .filter(Boolean);
  if (words.length === 0) return name;
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

/** A household name to start from: "Nina's home", or "Our home" before there's a name. */
export function suggestedHouseholdName(name: string): string {
  const first = name.trim().split(/\s+/)[0];
  return first ? `${first}'s home` : "Our home";
}
