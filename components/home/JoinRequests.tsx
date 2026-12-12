"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { IconPeople } from "@/components/ui/icons";
import { friendlyError } from "@/lib/supabase/errors";
import { joinedHref, requestSentence } from "@/lib/domain/joinRequests";
import { answerJoinRequest, loadMyJoinRequests, type JoinRequest } from "@/lib/joinRequests";

/** Requests from people you know to share something with you, each with Join and No thanks. */
export function JoinRequests({ onChanged }: { onChanged?: () => void }) {
  const router = useRouter();
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    loadMyJoinRequests()
      .then((r) => live && setRequests(r))
      .catch(() => live && setRequests([]));
    return () => {
      live = false;
    };
  }, []);

  if (requests.length === 0) return error ? <Notice>{error}</Notice> : null;

  async function answer(r: JoinRequest, yes: boolean) {
    setBusy(r.id);
    setError(null);
    try {
      const target = await answerJoinRequest(r.id, yes);
      setRequests((all) => all.filter((x) => x.id !== r.id));
      onChanged?.();
      if (yes) router.push(joinedHref(r.kind, target));
    } catch (e) {
      setError(friendlyError(e));
      setRequests((all) => all.filter((x) => x.id !== r.id));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Invitations" className="flex flex-col gap-2.5">
      {requests.map((r) => (
        <div key={r.id} className="rise flex flex-col gap-3 rounded-[var(--radius-card)] border border-check-line bg-check p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-card text-leaf" aria-hidden="true">
              <IconPeople className="size-5" />
            </span>
            <p className="min-w-0 flex-1 text-[15px] leading-snug">
              <b className="font-semibold">{requestSentence(r.fromName, r.what)}</b>
              <span className="block text-[13.5px] text-mute">You&apos;ll see only that, nothing else of theirs. You can leave at any time.</span>
            </p>
          </div>
          <div className="flex gap-2">
            <Button onClick={() => answer(r, true)} busy={busy === r.id} className="flex-1 sm:flex-none">
              Join
            </Button>
            <Button variant="ghost" onClick={() => answer(r, false)} disabled={busy !== null} className="flex-1 sm:flex-none">
              No thanks
            </Button>
          </div>
        </div>
      ))}
      {error ? <Notice>{error}</Notice> : null}
    </section>
  );
}
