/** The tip already shown today, so a new person meets one tip a day rather than one on every screen. */
export type TipDay = { day: string; id: string } | null;

export function readTipDay(raw: string | null): TipDay {
  try {
    const v = JSON.parse(raw ?? "null");
    return v && typeof v.day === "string" && typeof v.id === "string" ? { day: v.day, id: v.id } : null;
  } catch {
    return null;
  }
}

/** A tip shows until it's closed, and only if no other tip has had today. */
export function mayShowTip(id: string, dismissed: string[], shown: TipDay, today: string): boolean {
  if (dismissed.includes(id)) return false;
  return !shown || shown.day !== today || shown.id === id;
}
