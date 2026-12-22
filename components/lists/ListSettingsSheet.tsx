"use client";

import { Fragment, useEffect, useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { Field } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { IconCheck, IconGift, IconHouse, IconLock, IconPeople } from "@/components/ui/icons";
import { friendlyError } from "@/lib/supabase/errors";
import { KINDS, type ListKind, type ListVisibility, type OwnList } from "@/lib/domain/ownLists";
import type { ListSettings } from "@/lib/ownLists";
import { whoHave } from "@/lib/domain/names";
import { LIST_CATEGORIES, listCategory } from "@/lib/domain/listArt";
import { ListArt } from "@/components/lists/ListArt";

/** "people" is a group list whose people Michele ticks from home and family, rather than a link. */
type Choice = ListVisibility | "people";
type Option = {
  value: Choice;
  title: string;
  body: string;
  Icon: (p: { className?: string }) => React.ReactNode;
  group?: boolean;
};
export type Candidate = { userId: string; name: string };

/**
 * Making a list, or changing one you made: its name, what kind it is and who can see it.
 * With a list, it edits that list and offers to delete it.
 */
export function ListSettingsSheet({
  open,
  onClose,
  householdId,
  householdName,
  others,
  family = [],
  list,
  start,
  candidates = [],
  picked,
  onSave,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  /** Null for someone with no household of their own: then there's no "everyone at home" choice. */
  householdId: string | null;
  householdName: string | null;
  /** First names of the other people at home, for "You, Michele and…". */
  others: string[];
  /** First names of family with their own homes (presents only), for "…plus Molly and Carol". */
  family?: string[];
  list?: OwnList | null;
  /** For a new list: a ready-made start, such as "Christmas dinner" shared with family. */
  start?: {
    title: string;
    kind: ListKind;
    visibility: ListVisibility;
    category?: string | null;
  } | null;
  /** People at home and family with homes of their own, for "Pick people". */
  candidates?: Candidate[];
  /** Who's ticked on a "Pick people" list now; undefined if it isn't one. */
  picked?: string[];
  /** With people: a group list for exactly the people ticked. */
  onSave: (s: ListSettings & { people?: string[] }) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<ListKind>("todo");
  const [visibility, setVisibility] = useState<Choice>("me");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState<string | null>(null);
  /** Once someone picks the kind themselves, a picture no longer suggests one. */
  const [kindChosen, setKindChosen] = useState(false);
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Start from the list's own settings each time the sheet opens.
  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setTitle(list?.title ?? start?.title ?? "");
    setKind(list?.kind ?? start?.kind ?? "todo");
    setVisibility(picked ? "people" : (list?.visibility ?? (start?.visibility === "family" && !householdId ? "me" : start?.visibility) ?? "me"));
    setChosen(new Set(picked ?? []));
    setCategory(listCategory(list?.category ?? start?.category)?.id ?? null);
    setKindChosen(!!list);
    setConfirming(false);
    setError(null);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [open, list, start, householdId, picked]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy("save");
    setError(null);
    try {
      if (visibility === "people")
        await onSave({
          title,
          kind,
          visibility: "group",
          householdId,
          category,
          people: [...chosen],
        });
      else await onSave({ title, kind, visibility, householdId, category });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!onDelete) return;
    setBusy("delete");
    setError(null);
    try {
      await onDelete();
    } catch (err) {
      setError(friendlyError(err));
      setBusy(null);
    }
  }

  function pick(id: string | null) {
    setCategory(id);
    const c = listCategory(id);
    if (!c) return;
    // A new list takes the picture's name and kind, unless they've been filled in already.
    if (!title.trim()) setTitle(c.label);
    if (!kindChosen) setKind(c.kind);
  }

  const home = others.length === 0 ? "You and anyone who joins your household." : `You, ${joinNames(others)}.`;
  const options: Option[] = [
    {
      value: "me",
      title: "Just me",
      body: householdId ? "Nobody else sees it, not even people at home." : "Nobody else sees it.",
      Icon: IconLock,
    },
    ...(householdId
      ? [
          {
            value: "household" as const,
            title: `Everyone in ${householdName ?? "your household"}`,
            body: home,
            Icon: IconHouse,
          },
        ]
      : []),
    ...(householdId
      ? [
          {
            value: "family" as const,
            title: "Everyone at home and family",
            body:
              family.length > 0
                ? `Plus ${joinNames(family)}, ${whoHave(family.length)} their own home${family.length === 1 ? "" : "s"}. They see this list only.`
                : "Plus family with their own homes, once you add them on the People page. They see this list only.",
            Icon: IconGift,
          },
        ]
      : []),
    ...(householdId && candidates.length > 0
      ? [
          {
            value: "people" as const,
            title: "Pick people",
            body: "Just the people you tick, from home and family. They see this list only.",
            Icon: IconCheck,
          },
        ]
      : []),
    {
      value: "group",
      title: "A group I invite",
      body: "Friends or family elsewhere join with a link. They see this list only, never your home.",
      Icon: IconPeople,
      group: true,
    },
  ];

  return (
    <Sheet open={open} onClose={onClose} title={list ? "List settings" : "New list"} wide>
      {/* On a big screen: name, picture and kind on the left, who can see it on the right, so it all
          fits at once. On a phone it's one column, with the kind after who can see it. */}
      <form onSubmit={save} className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:gap-y-5">
        <div className="flex flex-col gap-4 max-lg:contents">
          <Field
            label="Name"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={60}
            placeholder="Christmas ideas, Jobs before the visit…"
            autoFocus={!list}
            required
          />

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 font-display text-sm font-bold">
              Picture <span className="font-sans font-normal text-mute">(if you like)</span>
            </legend>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(4.6rem,1fr))] gap-2">
              {[null, ...LIST_CATEGORIES].map((c) => {
                const on = category === (c?.id ?? null);
                return (
                  <label
                    key={c?.id ?? "none"}
                    className={`flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-[1.5px] px-1 pt-1.5 pb-2 text-center transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-leaf/50 ${c ? c.tint : "bg-card"} ${on ? "border-go shadow-[0_0_0_1px_var(--color-go)]" : "border-transparent"} ${!c && !on ? "border-line!" : ""}`}
                  >
                    <input type="radio" name="list-picture" value={c?.id ?? ""} checked={on} onChange={() => pick(c?.id ?? null)} className="sr-only" />
                    {c ? (
                      <ListArt src={c.art} className="size-12" />
                    ) : (
                      <span className="grid size-12 place-items-center text-[13px] font-semibold text-mute" aria-hidden="true">
                        —
                      </span>
                    )}
                    <span className="line-clamp-2 text-[12px] leading-tight font-semibold text-fg">{c?.label ?? "No picture"}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-1.5 max-lg:order-1">
            <legend className="mb-1.5 font-display text-sm font-bold">Kind of list</legend>
            <div className="flex gap-1 rounded-xl bg-sunk p-1">
              {KINDS.map((k) => (
                <label
                  key={k.kind}
                  className={`flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-[9px] px-2 text-center text-[14px] font-semibold transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-leaf/50 ${kind === k.kind ? "bg-card text-fg shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-mute"}`}
                >
                  <input
                    type="radio"
                    name="list-kind"
                    value={k.kind}
                    checked={kind === k.kind}
                    onChange={() => {
                      setKind(k.kind);
                      setKindChosen(true);
                    }}
                    className="sr-only"
                  />
                  {k.label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 font-display text-sm font-bold">Who can see it?</legend>
          {options.map((o) => {
            const on = visibility === o.value;
            return (
              <Fragment key={o.value}>
                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border-[1.5px] p-3 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-leaf/50 ${on ? "border-go bg-ok-bg/50" : "border-line bg-card"}`}
                >
                  <input type="radio" name="list-visibility" value={o.value} checked={on} onChange={() => setVisibility(o.value)} className="sr-only" />
                  <span
                    className={`grid size-10 shrink-0 place-items-center rounded-xl ${o.group ? "bg-plum-bg text-plum" : "bg-sage text-forest"}`}
                    aria-hidden="true"
                  >
                    <o.Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-[15.5px] font-bold">{o.title}</span>
                    <span className="block text-[14px] leading-snug text-mute">{o.body}</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`mt-2 size-[22px] shrink-0 rounded-full border-2 transition-all ${on ? "border-[7px] border-go" : "border-line"}`}
                  />
                </label>
                {o.value === "people" && on ? (
                  <div className="flex flex-col gap-1.5 rounded-2xl bg-sunk p-2" role="group" aria-label="Who sees it">
                    {candidates.map((c) => {
                      const on = chosen.has(c.userId);
                      return (
                        <label
                          key={c.userId}
                          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-leaf/50"
                        >
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() =>
                              setChosen((s) => {
                                const next = new Set(s);
                                if (on) next.delete(c.userId);
                                else next.add(c.userId);
                                return next;
                              })
                            }
                            className="sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className={`grid size-6 shrink-0 place-items-center rounded-md border-2 transition ${on ? "border-go bg-go text-on-go" : "border-line bg-card text-transparent"}`}
                          >
                            <IconCheck className="size-3.5" />
                          </span>
                          <span className="text-[15px] font-medium">{c.name}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : null}
              </Fragment>
            );
          })}
          {list && visibility !== "people" && stopping(picked ? "group" : list.visibility, visibility) ? (
            <p className="text-[13.5px] text-mute">
              {stopping(picked ? "group" : list.visibility, visibility)} will stop seeing it straight away, including anything they added.
            </p>
          ) : null}
        </fieldset>


        {error ? (
          <div className="order-1 col-span-full">
            <Notice>{error}</Notice>
          </div>
        ) : null}
        <Button
          type="submit"
          busy={busy === "save"}
          disabled={!title.trim() || busy !== null || (visibility === "people" && chosen.size === 0)}
          className="order-1 col-span-full max-sm:w-full sm:self-start sm:justify-self-start lg:col-span-1"
        >
          {list ? "Save" : "Make the list"}
        </Button>

        {list && onDelete ? (
          confirming ? (
            <div className="order-1 col-span-full flex flex-col gap-2 rounded-2xl border border-warn/40 bg-warn/5 p-3">
              <p className="text-[14px]">Delete “{list.title}” and everything on it? This can&apos;t be undone.</p>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => setConfirming(false)} className="flex-1">
                  Keep it
                </Button>
                <Button type="button" onClick={remove} busy={busy === "delete"} className="flex-1 bg-warn! text-white!">
                  Delete
                </Button>
              </div>
            </div>
          ) : (
            <Button type="button" variant="danger" onClick={() => setConfirming(true)} className="order-1 col-span-full self-start justify-self-start px-0 lg:col-span-1 lg:self-center lg:justify-self-end">
              Delete this list
            </Button>
          )
        ) : null}
      </form>
    </Sheet>
  );
}

/** Who loses sight of a list when it changes from one choice to another, or null if nobody does. */
export function stopping(from: ListVisibility, to: ListVisibility): string | null {
  if (from === to || from === "me") return null;
  if (from === "group") return "The group";
  if (from === "family") return to === "household" ? "Family" : "Everyone at home and family";
  return to === "family" ? null : "Everyone at home";
}

/** "Michele", "Michele and Carol", "Michele, Carol and Ollie". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
