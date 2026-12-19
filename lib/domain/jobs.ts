/**
 * Family jobs: a job on a list can come round every season or every month. A repeating job that's
 * been ticked off comes back by itself when its time comes round again, for everyone who can see the
 * list, without anything having to run on a server: it's due when it hasn't been done since this
 * time round started.
 */
import { todayIso } from "./dates";
import type { SeasonName } from "./seasons";

export type Repeat = "spring" | "summer" | "autumn" | "winter" | `m${number}`;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** The month each season starts in, in the northern hemisphere. Winter runs over New Year. */
const SEASON_START: Record<"spring" | "summer" | "autumn" | "winter", number> = { spring: 3, summer: 6, autumn: 9, winter: 12 };

export const REPEAT_CHOICES: { value: Repeat | ""; label: string }[] = [
  { value: "", label: "Just once" },
  { value: "spring", label: "Every spring" },
  { value: "summer", label: "Every summer" },
  { value: "autumn", label: "Every autumn" },
  { value: "winter", label: "Every winter" },
  ...MONTHS.map((m, i) => ({ value: `m${i + 1}` as Repeat, label: `Every ${m}` })),
];

export function isRepeat(v: string | null | undefined): v is Repeat {
  return !!v && /^(spring|summer|autumn|winter|m([1-9]|1[0-2]))$/.test(v);
}

/** "Every autumn", "Every March". */
export function repeatLabel(r: Repeat): string {
  return REPEAT_CHOICES.find((c) => c.value === r)?.label ?? "";
}

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** First month and how many months a repeat lasts, where you are. Seasons swap in the south; months don't. */
function span(r: Repeat, southern: boolean): { from: number; months: number } {
  if (r.startsWith("m")) return { from: Number(r.slice(1)), months: 1 };
  const m = SEASON_START[r as keyof typeof SEASON_START];
  return { from: southern ? ((m - 1 + 6) % 12) + 1 : m, months: 3 };
}

export type JobWindow = { start: string; until: string };

/** This time round, if it's around today: when it started and its last day, as yyyy-mm-dd. */
export function currentWindow(r: Repeat, today: string = todayIso(), southern = false): JobWindow | null {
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
  const [y, m] = today.split("-").map(Number) as [number, number];
  const { from } = span(r, southern);
  const year = from > m ? y : y + 1;
  return `${year}-${pad(from)}-01`;
}

/** "in March" or "in September", for a job that's waiting for its time. */
export function comesBack(r: Repeat, today: string = todayIso(), southern = false): string {
  const next = nextStart(r, today, southern);
  return `in ${MONTHS[Number(next.slice(5, 7)) - 1]}`;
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
  return e.doneAt && e.doneAt.slice(0, 10) >= w.start ? "done" : "open";
}

/** Which season's card a repeating job belongs on, as people there would say it. */
export function repeatSeason(r: Repeat, southern = false): SeasonName {
  if (!r.startsWith("m")) return (r.charAt(0).toUpperCase() + r.slice(1)) as SeasonName;
  const m = (Number(r.slice(1)) - 1 + (southern ? 6 : 0)) % 12;
  return (["Winter", "Winter", "Spring", "Spring", "Spring", "Summer", "Summer", "Summer", "Autumn", "Autumn", "Autumn", "Winter"] as const)[m]!;
}
