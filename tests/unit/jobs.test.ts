import { describe, expect, it } from "vitest";
import { comesBack, currentWindow, isRepeat, jobState, nextStart, repeatLabel, repeatSeason } from "@/lib/domain/jobs";
import { splitEntries, type ListEntry } from "@/lib/domain/ownLists";
import { defaultJobsList } from "@/components/home/AddJobSheet";

describe("jobs every day, week or month", () => {
  it("knows the words", () => {
    expect(isRepeat("daily")).toBe(true);
    expect(isRepeat("weekly")).toBe(true);
    expect(isRepeat("monthly")).toBe(true);
    expect(repeatLabel("weekly")).toBe("Every week");
  });

  it("finds today, this week (Monday to Sunday) and this month", () => {
    expect(currentWindow("daily", "2026-12-19")).toEqual({ start: "2026-12-19", until: "2026-12-19" });
    // 19 December 2026 is a Saturday.
    expect(currentWindow("weekly", "2026-12-19")).toEqual({ start: "2026-12-14", until: "2026-12-20" });
    expect(currentWindow("weekly", "2026-12-14")).toEqual({ start: "2026-12-14", until: "2026-12-20" });
    expect(currentWindow("weekly", "2026-12-31")).toEqual({ start: "2026-12-28", until: "2027-01-03" });
    expect(currentWindow("monthly", "2028-02-10")).toEqual({ start: "2028-02-01", until: "2028-02-29" });
    expect(nextStart("daily", "2026-12-31")).toBe("2027-01-01");
    expect(nextStart("weekly", "2026-12-19")).toBe("2026-12-21");
    expect(nextStart("monthly", "2026-12-19")).toBe("2027-01-01");
  });

  it("comes back open the next day, week or month, and never waits", () => {
    expect(jobState({ repeat: "daily", doneAt: "2026-12-19" }, "2026-12-19")).toBe("done");
    expect(jobState({ repeat: "daily", doneAt: "2026-12-18" }, "2026-12-19")).toBe("open");
    expect(jobState({ repeat: "weekly", doneAt: "2026-12-14" }, "2026-12-20")).toBe("done");
    expect(jobState({ repeat: "weekly", doneAt: "2026-12-13" }, "2026-12-14")).toBe("open");
    expect(jobState({ repeat: "monthly", doneAt: "2026-11-30" }, "2026-12-01")).toBe("open");
    expect(jobState({ repeat: "monthly", doneAt: null }, "2026-12-01")).toBe("open");
  });
});

describe("when a job comes round", () => {
  it("knows seasons and months", () => {
    expect(isRepeat("autumn")).toBe(true);
    expect(isRepeat("m12")).toBe(true);
    expect(isRepeat("m13")).toBe(false);
    expect(isRepeat("")).toBe(false);
    expect(repeatLabel("m3")).toBe("Every March");
    expect(repeatLabel("winter")).toBe("Every winter");
  });

  it("finds this time round", () => {
    expect(currentWindow("autumn", "2026-10-15")).toEqual({ start: "2026-09-01", until: "2026-11-30" });
    expect(currentWindow("autumn", "2026-12-01")).toBeNull();
    expect(currentWindow("m2", "2028-02-10")).toEqual({ start: "2028-02-01", until: "2028-02-29" });
  });

  it("lets winter run over New Year", () => {
    expect(currentWindow("winter", "2026-12-19")).toEqual({ start: "2026-12-01", until: "2027-02-28" });
    expect(currentWindow("winter", "2027-01-05")).toEqual({ start: "2026-12-01", until: "2027-02-28" });
    expect(currentWindow("winter", "2027-03-01")).toBeNull();
  });

  it("swaps seasons in the south, not months", () => {
    expect(currentWindow("spring", "2026-10-01", true)).toEqual({ start: "2026-09-01", until: "2026-11-30" });
    expect(currentWindow("m10", "2026-10-01", true)).toEqual({ start: "2026-10-01", until: "2026-10-31" });
    expect(repeatSeason("m10", true)).toBe("Spring");
    expect(repeatSeason("m10")).toBe("Autumn");
  });

  it("says when it comes back", () => {
    expect(nextStart("spring", "2026-12-19")).toBe("2027-03-01");
    expect(nextStart("m12", "2026-12-19")).toBe("2027-12-01");
    expect(comesBack("autumn", "2026-12-19")).toBe("in September");
  });
});

describe("jobState", () => {
  it("keeps a one-off job open until it's done", () => {
    expect(jobState({ doneAt: null })).toBe("open");
    expect(jobState({ doneAt: "2026-01-01T10:00:00Z" })).toBe("done");
  });

  it("brings a repeating job back when its time comes round", () => {
    const gutters = { repeat: "autumn" as const, doneAt: "2025-10-20T10:00:00Z" };
    expect(jobState(gutters, "2026-09-01")).toBe("open");
    expect(jobState({ ...gutters, doneAt: "2026-09-02T10:00:00Z" }, "2026-10-01")).toBe("done");
    expect(jobState(gutters, "2026-12-19")).toBe("later");
    expect(jobState({ repeat: "autumn", doneAt: null }, "2026-12-19")).toBe("later");
  });
});

const entry = (o: Partial<ListEntry>): ListEntry => ({
  id: "e",
  listId: "l",
  text: "x",
  note: null,
  addedBy: null,
  addedAt: "2026-11-01",
  doneAt: null,
  doneBy: null,
  ...o,
});

describe("splitEntries with jobs", () => {
  it("puts jobs waiting for their season in later", () => {
    const { open, done, later } = splitEntries(
      [entry({ id: "gate" }), entry({ id: "gutters", repeat: "autumn" }), entry({ id: "lights", repeat: "winter", doneAt: "2026-12-02T09:00:00Z" })],
      "2026-12-19",
    );
    expect(open.map((e) => e.id)).toEqual(["gate"]);
    expect(done.map((e) => e.id)).toEqual(["lights"]);
    expect(later.map((e) => e.id)).toEqual(["gutters"]);
  });
});

describe("defaultJobsList", () => {
  const l = (id: string, o: Partial<{ title: string; visibility: "me" | "household" | "family" | "group"; category: string | null; createdAt: string }>) => ({
    id,
    owner: "m",
    householdId: "h",
    title: "List",
    kind: "todo" as const,
    visibility: "household" as const,
    category: null,
    createdAt: "2026-11-01",
    ...o,
  });
  it("prefers a shared jobs list", () => {
    expect(defaultJobsList([l("a", { title: "Packing" }), l("b", { title: "Family jobs", visibility: "family" }), l("c", { title: "My jobs", visibility: "me" })])?.id).toBe("b");
  });
  it("falls back to any shared to-do list, or none", () => {
    expect(defaultJobsList([l("a", { title: "Packing" })])?.id).toBe("a");
    expect(defaultJobsList([])).toBeNull();
  });
});
