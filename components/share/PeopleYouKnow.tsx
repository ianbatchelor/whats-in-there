"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { IconCheck } from "@/components/ui/icons";
import { friendlyError } from "@/lib/supabase/errors";
import { sentNote } from "@/lib/domain/joinRequests";
import { askToJoin, cancelJoinRequest, loadPeopleToAsk, type JoinKind, type KnownPerson } from "@/lib/joinRequests";

/**
 * People you already share something with, as names to tick. Ticking and sending asks them
 * "Would you like to join?"; nothing changes for them until they say yes. Shows nothing when
 * there's nobody to ask, so a Share screen looks as before.
 */
export function PeopleYouKnow({
  kind,
  targetId,
  open,
  title = "People you know",
  exclude,
  onSent,
}: {
  kind: JoinKind;
  targetId: string;
  open: boolean;
  title?: string;
  /** People this screen already offers another way (family on a place's sheet). */
  exclude?: string[];
  onSent?: () => void;
}) {
  const [people, setPeople] = useState<KnownPerson[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  const skip = exclude?.join(",") ?? "";
  const refresh = useCallback(async () => {
    try {
      const all = await loadPeopleToAsk(kind, targetId);
      const out = new Set(skip.split(","));
      setPeople(all.filter((p) => !out.has(p.userId)));
    } catch {
      setPeople([]);
    }
  }, [kind, targetId, skip]);

  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setPicked(new Set());
    setSaid(null);
    setError(null);
    /* eslint-enable react-hooks/set-state-in-effect */
    refresh();
  }, [open, refresh]);

  if (!people || people.length === 0) return said ? <Notice tone="info">{said}</Notice> : null;

  function toggle(id: string) {
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function work(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    setSaid(null);
    try {
      await fn();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  const send = () =>
    work("send", async () => {
      const ids = [...picked];
      const names = people.filter((p) => picked.has(p.userId)).map((p) => p.name);
      await askToJoin(kind, targetId, ids);
      setPicked(new Set());
      setSaid(sentNote(names));
      await refresh();
      onSent?.();
    });

  const cancel = (p: KnownPerson) =>
    work(p.userId, async () => {
      await cancelJoinRequest(kind, targetId, p.userId);
      await refresh();
    });

  return (
    <section aria-labelledby={`known-${targetId}`} className="flex flex-col gap-2">
      <div>
        <h3 id={`known-${targetId}`} className="font-display text-sm font-bold">
          {title}
        </h3>
        <p className="text-[13.5px] text-mute">Tick anyone you&apos;d like to ask. They choose whether to join.</p>
      </div>
      <ul className="overflow-hidden rounded-2xl border border-line bg-card">
        {people.map((p) => {
          const on = picked.has(p.userId);
          return (
            <li key={p.userId} className="border-b border-line last:border-b-0">
              {p.asked ? (
                <div className="flex min-h-12 items-center gap-3 px-3.5">
                  <span className="min-w-0 flex-1 truncate">
                    {p.name} <span className="text-mute">· asked, waiting for them</span>
                  </span>
                  <button
                    onClick={() => cancel(p)}
                    disabled={busy !== null}
                    className="min-h-10 shrink-0 text-[13.5px] font-semibold text-mute hover:text-warn"
                  >
                    Take back
                  </button>
                </div>
              ) : (
                <button
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(p.userId)}
                  className="flex min-h-12 w-full items-center gap-3 px-3.5 text-left transition hover:bg-sunk/50"
                >
                  <span
                    aria-hidden="true"
                    className={`grid size-[22px] shrink-0 place-items-center rounded-md border-[1.5px] ${on ? "border-go bg-go text-on-go" : "border-line bg-card"}`}
                  >
                    {on ? <IconCheck className="size-3.5" /> : null}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {picked.size > 0 ? (
        <Button onClick={send} busy={busy === "send"} className="self-start max-sm:w-full">
          Ask {picked.size === 1 ? "them" : `all ${picked.size}`} to join
        </Button>
      ) : null}
      {said ? <Notice tone="info">{said}</Notice> : null}
      {error ? <Notice>{error}</Notice> : null}
    </section>
  );
}
