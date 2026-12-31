/**
 * Christmas: one page that brings together what the app already knows for it. The present lists,
 * lists made for the day, decorations stored in boxes, and room to make in the freezer.
 */
import type { WishClaim, WishIdea, WishList } from "@/lib/domain/presents";

const DAY = 86_400_000;

/** Whole days from today until 25 December (this year's, or next year's once it has passed). */
export function daysToChristmas(now: Date = new Date()): number {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let christmas = Date.UTC(now.getFullYear(), 11, 25);
  if (today > christmas) christmas = Date.UTC(now.getFullYear() + 1, 11, 25);
  return Math.round((christmas - today) / DAY);
}

/** From 1 November to Boxing Day the app shows Christmas on Home and Lists. */
export function isChristmasTime(now: Date = new Date()): boolean {
  const m = now.getMonth();
  return m === 10 || (m === 11 && now.getDate() <= 26);
}

/** "41 days to go", "Tomorrow", "Today", and on Boxing Day a kind word instead of a whole year to go. */
export function countdown(days: number): string {
  if (days > 300) return "Hope it was a good one";
  if (days === 0) return "It's Christmas Day";
  if (days === 1) return "Christmas is tomorrow";
  return `${days} days to go`;
}

const WORDS = /\b(christmas|xmas|festive|advent|boxing day|new year|decorations?|baubles?|tinsel|fairy lights|tree lights|crackers?|wrapping|gift wrap|nativity|wreaths?|stockings?|santa|reindeer|mince pies?|stollen|panettone|yule)\b/i;

/** A list, place or thing that's about Christmas, from its name. */
export function isChristmassy(name: string): boolean {
  return WORDS.test(name);
}

/** The words to look for in what's stored, for one database search. */
export const CHRISTMAS_SEARCH = ["christmas", "xmas", "decoration", "bauble", "tinsel", "fairy light", "cracker", "wrapping", "wreath", "stocking", "advent", "nativity"];

export type PersonPresents = {
  userId: string | null;
  name: string;
  ideas: number;
  /** Ideas someone has said they're getting (never shown for your own list). */
  taken: number;
  /** Ideas you said you're getting. */
  yours: number;
};

/** Per person, how their list is going: ideas, how many are taken, and how many by you. */
export function presentProgress(
  people: { userId: string | null; name: string; list: WishList | null }[],
  ideas: WishIdea[],
  claims: WishClaim[],
  me: string,
): PersonPresents[] {
  const claimed = new Map(claims.map((c) => [c.ideaId, c]));
  return people.map((p) => {
    const mine = p.list ? ideas.filter((i) => i.listId === p.list!.id) : [];
    const own = p.userId === me;
    return {
      userId: p.userId,
      name: p.name,
      ideas: mine.length,
      taken: own ? 0 : mine.filter((i) => claimed.has(i.id)).length,
      yours: own ? 0 : mine.filter((i) => claimed.get(i.id)?.claimedBy === me).length,
    };
  });
}

/** One line for a person's row: "You're getting 1 · 3 of 5 still free", "No ideas yet". Worded like Home's Christmas card. */
export function progressLine(p: PersonPresents, own: boolean, after = false): string {
  // After Christmas there's nothing to ask for: what's left on your list waits for birthdays or next year.
  if (own && after)
    return p.ideas === 0 ? "Start next year's list whenever you like" : `${p.ideas} ${p.ideas === 1 ? "idea" : "ideas"} still on your list, for birthdays or next year`;
  if (own) return p.ideas === 0 ? "Add some ideas so people know what to get you" : `${p.ideas} ${p.ideas === 1 ? "idea" : "ideas"} on your list`;
  if (p.ideas === 0) return "No ideas yet";
  const parts = [p.yours > 0 ? `You're getting ${p.yours}` : null, `${p.ideas - p.taken} of ${p.ideas} still free`];
  return parts.filter(Boolean).join(" · ");
}

/** 27 December to Twelfth Night: Lists leads with putting Christmas away instead of nothing at all. */
export function isPackingAway(now: Date = new Date()): boolean {
  const m = now.getMonth(),
    d = now.getDate();
  return (m === 11 && d >= 27) || (m === 0 && d <= 6);
}

/** From 1 to 26 December Home gives Christmas a card of its own, instead of one line. */
export function isChristmasRun(now: Date = new Date()): boolean {
  return now.getMonth() === 11 && now.getDate() <= 26;
}

/**
 * For Home's December card: the lists still with ideas nobody has said they're getting, most to
 * sort first, as "Mia: 2 of 3 still free". Your own list is left out, so it never gives anything away.
 */
export function stillToSort(progress: PersonPresents[], me: string, max = 3): string[] {
  return progress
    .filter((p) => p.userId !== me && p.ideas > p.taken)
    .sort((a, b) => b.ideas - b.taken - (a.ideas - a.taken) || a.name.localeCompare(b.name))
    .slice(0, max)
    .map((p) => `${p.name.trim().split(/\s+/)[0]}: ${p.ideas - p.taken} of ${p.ideas} still free`);
}
