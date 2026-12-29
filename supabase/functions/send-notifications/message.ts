// What a notification says, and where tapping it goes. Kept apart from index.ts so the app's tests can
// check the wording (tests/unit/notifications.test.ts).

/** One row of public.notifications_due(). */
export type Due = {
  event_ids: number[];
  recipient: string;
  target_kind: "wish_list" | "list" | "place" | "book_club" | "invite";
  target_id: string;
  actors: string[];
  things: string[];
  total: number;
  /** For places: how many of them were taken out (the rest went in). */
  took?: number;
  list_title: string | null;
  list_kind: string | null;
  for_user: string | null;
  for_name: string | null;
  household_id: string | null;
  /** A daily summary rather than a message per change. */
  daily?: boolean;
  devices: { token: string; env: "production" | "sandbox" | null }[];
};

export type Message = {
  title: string;
  body: string;
  /** The app page to open when it's tapped. */
  url: string;
  /** For present lists: whose household's lists to show (someone can be in more than one). */
  circle?: string;
  /** Notifications about the same list stack together on the phone. */
  thread: string;
};

const first = (name: string) => name.trim().split(/\s+/)[0] || name;

/** "Shel", "Shel and Ian", "Shel, Ian and Carol", "Shel and 3 others". */
export function whoDid(names: string[]): string {
  const n = names.map(first);
  if (n.length === 0) return "Someone";
  if (n.length === 1) return n[0]!;
  if (n.length === 2) return `${n[0]} and ${n[1]}`;
  if (n.length === 3) return `${n[0]}, ${n[1]} and ${n[2]}`;
  return `${n[0]} and ${n.length - 1} others`;
}

const short = (s: string, max = 60) => {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

/** "Lego set", "Lego set and Scarf", "Lego set, Scarf and 3 more". */
function some(things: string[], total: number): string {
  const t = things.slice(0, 2).map((x) => short(x, 40));
  if (total <= 1 || t.length === 1) return t[0] ?? "";
  if (total === 2) return `${t[0]} and ${t[1]}`;
  return `${t[0]}, ${t[1]} and ${total - 2} more`;
}

export function message(d: Due): Message {
  const who = whoDid(d.actors);
  if (d.target_kind === "wish_list") {
    const books = d.list_kind === "books";
    const whose = d.for_name ? `${first(d.for_name)}'s ${books ? "book wish list" : "wish list"}` : books ? "Book wish list" : "Wish list";
    const body =
      d.total <= 1 ? `${who} added ${short(d.things[0] ?? "an idea")}` : `${who} added ${d.total} ${books ? "books" : "ideas"}: ${some(d.things, d.total)}`;
    const key = d.for_user ?? d.target_id;
    return {
      title: whose,
      body,
      url: books ? `/books/?for=${key}` : `/presents/?for=${key}`,
      circle: books ? undefined : (d.household_id ?? undefined),
      thread: d.target_id,
    };
  }
  if (d.target_kind === "book_club") {
    // Each Book Club event is a whole sentence ("Gus asked to borrow Rebecca").
    const body = d.total <= 1 ? short(d.things[0] ?? "Something's happened", 160) : `${short(d.things[0] ?? "", 100)}, and ${d.total - 1} more`;
    return { title: d.list_title ?? "Book Club", body, url: "/book-clubs/", thread: `club:${d.target_id}` };
  }
  if (d.target_kind === "invite") {
    // "Ian would like to share the Garage freezer with you". Each request is its own notification.
    return { title: "Want to join?", body: short(d.things[0] ?? "Someone would like to share something with you", 160), url: "/", thread: `invite:${d.target_id}` };
  }
  if (d.target_kind === "place") {
    const took = d.took ?? 0;
    const verb = took === 0 ? "added" : took === d.total ? "took out" : "changed";
    const body = d.total <= 1 ? `${who} ${verb} ${short(d.things[0] ?? "something")}` : `${who} ${verb} ${d.total} things: ${some(d.things, d.total)}`;
    return { title: d.daily ? `Today in ${d.list_title ?? "your place"}` : (d.list_title ?? "Your place"), body, url: `/place/?id=${d.target_id}`, thread: d.target_id };
  }
  const body = d.total <= 1 ? `${who} added ${short(d.things[0] ?? "something")}` : `${who} added ${d.total} things: ${some(d.things, d.total)}`;
  const title = d.list_title ?? "Your list";
  return { title: d.daily ? `Today on ${title}` : title, body, url: `/my-list/?id=${d.target_id}`, thread: d.target_id };
}

/** One row of public.place_reminders_due(). */
export type Reminder = {
  recipient: string;
  place_id: string;
  place_name: string;
  place_type: string;
  day: string;
  soon: string[];
  soon_total: number;
  frozen: string[];
  frozen_total: number;
  devices: Due["devices"];
};

/** "Garage freezer: Use soon: Mince and Peas. In the freezer over 3 months: Old lamb." */
export function reminder(r: Reminder): Message {
  const parts: string[] = [];
  if (r.soon_total > 0) parts.push(`Use soon: ${some(r.soon, r.soon_total)}.`);
  if (r.frozen_total > 0) parts.push(`In the freezer over 3 months: ${some(r.frozen, r.frozen_total)}.`);
  return { title: r.place_name, body: parts.join(" "), url: `/place/?id=${r.place_id}`, thread: `${r.place_id}:reminder` };
}

/** One row of public.lent_reminders_due(): things someone lent that have been away a long time. */
export type LentReminder = {
  recipient: string;
  day: string;
  item_ids: string[];
  /** Longest away first. */
  items: { name: string; to: string; on: string }[];
  total: number;
  devices: Due["devices"];
};

/** Whole months from one yyyy-mm-dd to another. */
function monthsFrom(from: string, to: string): number {
  const [y1, m1, d1] = from.slice(0, 10).split("-").map(Number);
  const [y2, m2, d2] = to.slice(0, 10).split("-").map(Number);
  return Math.max(0, (y2! - y1!) * 12 + (m2! - m1!) - (d2! < d1! ? 1 : 0));
}

/** "a month", "2 months", "over a year", "over 2 years". */
export function awayFor(from: string, to: string): string {
  const m = monthsFrom(from, to);
  if (m >= 24) return `over ${Math.floor(m / 12)} years`;
  if (m >= 12) return "over a year";
  return m <= 1 ? "a month" : `${m} months`;
}

/** "Carol has had your Drill for 2 months." plus how many more are still out. */
export function lentReminder(r: LentReminder): Message {
  const top = r.items[0];
  const more = r.total - 1;
  const lead = top ? `${first(top.to)} has had your ${short(top.name, 40)} for ${awayFor(top.on, r.day)}` : "Something you lent is still away";
  const body = more <= 0 ? `${lead}. Time to ask for it back?` : `${lead}, and ${more} more ${more === 1 ? "thing is" : "things are"} still lent out.`;
  return { title: "Still lent out", body, url: "/lent/", thread: "lent" };
}
