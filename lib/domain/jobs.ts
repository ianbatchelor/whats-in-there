/**
 * Family jobs: a job on a list can come round every day, week or month, every season, or in a set
 * month each year. A repeating job that's
 * been ticked off comes back by itself when its time comes round again, for everyone who can see the
 * list, without anything having to run on a server: it's due when it hasn't been done since this
 * time round started.
 */
import { todayIso } from "./dates";
import type { SeasonName } from "./seasons";

export type Repeat = "daily" | "weekly" | "monthly" | "spring" | "summer" | "autumn" | "winter" | `m${number}`;

/** Every day, week or month: always around, so never waits on the list or shows on the Season page. */
const OFTEN = ["daily", "weekly", "monthly"] as const;
export function isOften(r: Repeat): r is (typeof OFTEN)[number] {
  return (OFTEN as readonly string[]).includes(r);
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** The month each season starts in, in the northern hemisphere. Winter runs over New Year. */
const SEASON_START: Record<"spring" | "summer" | "autumn" | "winter", number> = { spring: 3, summer: 6, autumn: 9, winter: 12 };

export const REPEAT_CHOICES: { value: Repeat | ""; label: string }[] = [
  { value: "", label: "Just once" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "monthly", label: "Every month" },
  { value: "spring", label: "Every spring" },
  { value: "summer", label: "Every summer" },
  { value: "autumn", label: "Every autumn" },
  { value: "winter", label: "Every winter" },
  ...MONTHS.map((m, i) => ({ value: `m${i + 1}` as Repeat, label: `Every ${m}` })),
];

export function isRepeat(v: string | null | undefined): v is Repeat {
  return !!v && /^(daily|weekly|monthly|spring|summer|autumn|winter|m([1-9]|1[0-2]))$/.test(v);
}

/** "Every day", "Every autumn", "Every March". */
export function repeatLabel(r: Repeat): string {
  return REPEAT_CHOICES.find((c) => c.value === r)?.label ?? "";
}

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};

/** Today, this week (Monday to Sunday) or this month. */
function oftenWindow(r: (typeof OFTEN)[number], today: string): JobWindow {
  if (r === "daily") return { start: today, until: today };
  if (r === "weekly") {
    const back = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
    const start = addDays(today, -back);
    return { start, until: addDays(start, 6) };
  }
  const [y, m] = today.split("-").map(Number) as [number, number];
  return { start: `${y}-${pad(m)}-01`, until: `${y}-${pad(m)}-${pad(lastDay(y, m))}` };
}

/** First month and how many months a repeat lasts, where you are. Seasons swap in the south; months don't. */
function span(r: Exclude<Repeat, (typeof OFTEN)[number]>, southern: boolean): { from: number; months: number } {
  if (r.startsWith("m")) return { from: Number(r.slice(1)), months: 1 };
  const m = SEASON_START[r as keyof typeof SEASON_START];
  return { from: southern ? ((m - 1 + 6) % 12) + 1 : m, months: 3 };
}

export type JobWindow = { start: string; until: string };

/** This time round, if it's around today: when it started and its last day, as yyyy-mm-dd. */
export function currentWindow(r: Repeat, today: string = todayIso(), southern = false): JobWindow | null {
  if (isOften(r)) return oftenWindow(r, today);
  const [y, m] = today.split("-").map(Number) as [number, number];
  const { from, months } = span(r, southern);
  // How many months into the window today is, counting round the year.
  const into = (m - from + 12) % 12;
  if (into >= months) return null;
  const startYear = m >= from ? y : y - 1;
  const endMonthRaw = from + months - 1;
  const endYear = startYear + (endMonthRaw > 12 ? 1 : 0);
  const endMonth = ((endMonthRaw - 1) % 12) + 1;
  return { start: `${startYear}-${pad(from)}-01`, until: `${endYear}-${pad(endMonth)}-${pad(lastDay(endYear, endMonth))}` };
}

/** When it next comes round, as yyyy-mm-dd: the start of the next window after today. */
export function nextStart(r: Repeat, today: string = todayIso(), southern = false): string {
  if (isOften(r)) return addDays(oftenWindow(r, today).until, 1);
  const [y, m] = today.split("-").map(Number) as [number, number];
  const { from } = span(r, southern);
  const year = from > m ? y : y + 1;
  return `${year}-${pad(from)}-01`;
}

/** "in March" or "in September", for a job that's waiting for its time. */
export function comesBack(r: Repeat, today: string = todayIso(), southern = false): string {
  if (r === "daily") return "tomorrow";
  if (r === "weekly") return "on Monday";
  const next = nextStart(r, today, southern);
  return `in ${MONTHS[Number(next.slice(5, 7)) - 1]}`;
}

/** The day something was done where you are: a job ticked at 00:30 counts for that day, not the one before. */
function localDay(at: string): string {
  return at.length <= 10 ? at : todayIso(new Date(at));
}

export type JobState = "open" | "done" | "later";

/**
 * Where a job goes on its list. A one-off job is open until ticked off. A repeating one is open in its
 * season until done this time round; outside its season it waits ("later"), done or not.
 */
export function jobState(e: { repeat?: Repeat | null; doneAt: string | null }, today: string = todayIso(), southern = false): JobState {
  if (!e.repeat) return e.doneAt ? "done" : "open";
  const w = currentWindow(e.repeat, today, southern);
  if (!w) return "later";
  return e.doneAt && localDay(e.doneAt) >= w.start ? "done" : "open";
}

/** Which season's card a repeating job belongs on, as people there would say it. */
export function repeatSeason(r: Exclude<Repeat, (typeof OFTEN)[number]>, southern = false): SeasonName {
  if (!r.startsWith("m")) return (r.charAt(0).toUpperCase() + r.slice(1)) as SeasonName;
  const m = (Number(r.slice(1)) - 1 + (southern ? 6 : 0)) % 12;
  return (["Winter", "Winter", "Spring", "Spring", "Spring", "Summer", "Summer", "Summer", "Autumn", "Autumn", "Autumn", "Winter"] as const)[m]!;
}
