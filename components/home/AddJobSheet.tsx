"use client";

import { useEffect, useId, useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { Field } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { RepeatPicker } from "@/components/lists/RepeatPicker";
import { friendlyError } from "@/lib/supabase/errors";
import { addEntry, createList, loadLists } from "@/lib/ownLists";
import type { Repeat } from "@/lib/domain/jobs";
import type { OwnList } from "@/lib/domain/ownLists";
import type { SeasonName } from "@/lib/domain/seasons";

const NEW = "new";

/** The list a new job goes on by default: a jobs list that others see, newest first. */
export function defaultJobsList(lists: OwnList[]): OwnList | null {
  const todo = lists.filter((l) => l.kind === "todo").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const shared = todo.filter((l) => l.visibility !== "me");
  const jobsy = (l: OwnList) => l.category === "household" || /jobs?\b/i.test(l.title);
  return shared.find(jobsy) ?? todo.find(jobsy) ?? shared[0] ?? null;
}

/**
 * Adding your own job to the Season page. It goes on a to-do list (so everyone who sees that list
 * sees the job, family included), and comes round each season or month. With no list yet, it makes
 * "Family jobs" for everyone at home, and family too if there are any.
 */
export function AddJobSheet({
  open,
  onClose,
  season,
  householdId,
  withFamily,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  season: SeasonName;
  householdId: string;
  withFamily: boolean;
  onAdded: (listTitle: string) => void;
}) {
  const listId = useId();
  const [text, setText] = useState("");
  const [repeat, setRepeat] = useState<Repeat | null>(null);
  const [lists, setLists] = useState<OwnList[] | null>(null);
  const [target, setTarget] = useState<string>(NEW);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setText("");
    setRepeat(season.toLowerCase() as Repeat);
    setError(null);
    setLists(null);
    /* eslint-enable react-hooks/set-state-in-effect */
    let live = true;
    loadLists()
      .catch(() => [] as OwnList[])
      .then((all) => {
        if (!live) return;
        const todo = all.filter((l) => l.kind === "todo");
        setLists(todo);
        setTarget(defaultJobsList(todo)?.id ?? NEW);
      });
    return () => {
      live = false;
    };
  }, [open, season]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      let id = target;
      let title = lists?.find((l) => l.id === target)?.title ?? "Family jobs";
      if (target === NEW) {
        id = await createList({
          title: "Family jobs",
          kind: "todo",
          visibility: withFamily ? "family" : "household",
          householdId,
          category: "household",
        });
        title = "Family jobs";
      }
      await addEntry(id, text, null, null, repeat);
      onAdded(title);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  const chosen = lists?.find((l) => l.id === target);
  return (
    <Sheet open={open} onClose={onClose} title="Add a job">
      <form onSubmit={save} className="flex flex-col gap-4">
        <Field label="Job" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Clear the gutters" autoFocus required />
        <RepeatPicker
          seasonal
          value={repeat}
          onChange={setRepeat}
          hint="Each year it shows up here in its season, for everyone who sees the list, and comes back after it's ticked off."
        />
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={listId} className="font-display text-sm font-bold">
            On the list
          </label>
          <select
            id={listId}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            disabled={lists === null}
            className="min-h-12 w-full rounded-2xl border border-line bg-card px-4 text-base text-fg focus:border-leaf focus:ring-4 focus:ring-leaf/15 focus:outline-none"
          >
            {(lists ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
                {l.visibility === "me" ? " (just you)" : ""}
              </option>
            ))}
            <option value={NEW}>A new list: Family jobs</option>
          </select>
          <p className="text-sm text-mute">
            {target === NEW
              ? withFamily
                ? "Everyone at home and family will see it. You can pick people instead in the list's settings."
                : "Everyone at home will see it. You can pick people instead in the list's settings."
              : chosen?.visibility === "me"
                ? "Only you see this list, so only you will see the job."
                : "Everyone who sees that list sees the job."}
          </p>
        </div>
        {error ? <Notice>{error}</Notice> : null}
        <Button type="submit" busy={busy} disabled={!text.trim() || busy || lists === null} className="max-sm:w-full sm:self-start">
          Add the job
        </Button>
      </form>
    </Sheet>
  );
}
