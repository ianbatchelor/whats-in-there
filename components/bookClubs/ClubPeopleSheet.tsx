"use client";

import { useEffect, useState } from "react";
import { EmailFirst, useIsTrial } from "@/components/account/AddEmail";
import { PeopleYouKnow } from "@/components/share/PeopleYouKnow";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { IconCopy, IconLink, IconShare } from "@/components/ui/icons";
import { friendlyError } from "@/lib/supabase/errors";
import { publicOrigin } from "@/lib/config";
import { MAX_CLUB_PEOPLE, clubJoinMessage, clubJoinUrl, type BookClub, type ClubPerson } from "@/lib/domain/bookClubs";
import { clubLinkExpiry, deleteClub, leaveClub, makeClubLink, renameClub, stopClubLink } from "@/lib/bookClubs";

/**
 * The people in a Book Club. The organiser sends the invitation link, renames the club, takes
 * someone out or ends the club; anyone can leave. Members see names only, never emails.
 */
export function ClubPeopleSheet({
  open,
  onClose,
  club,
  people,
  me,
  onChanged,
  onGone,
}: {
  open: boolean;
  onClose: () => void;
  club: BookClub;
  people: ClubPerson[];
  me: string;
  onChanged: () => void;
  /** After leaving or ending the club. */
  onGone: (message: string) => void;
}) {
  const trial = useIsTrial();
  const organiser = club.isOrganiser;
  const [token, setToken] = useState<string | null>(null);
  const [expires, setExpires] = useState<string | null | undefined>(undefined);
  const [name, setName] = useState(club.name);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);

  useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setSaid(null);
    setError(null);
    setEnding(false);
    setName(club.name);
    /* eslint-enable react-hooks/set-state-in-effect */
    if (!organiser) return;
    clubLinkExpiry(club.id)
      .then(setExpires)
      .catch(() => setExpires(null));
  }, [open, organiser, club.id, club.name]);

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

  const url = token ? clubJoinUrl(publicOrigin(), token) : null;
  const full = people.length >= MAX_CLUB_PEOPLE;

  const newLink = () =>
    work("make", async () => {
      const made = await makeClubLink(club.id);
      setToken(made.token);
      setExpires(made.expiresAt);
    });

  async function send() {
    if (!url) return;
    const text = clubJoinMessage(club.name, url);
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setSaid("Message and link copied. Paste them into a text or WhatsApp.");
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") setSaid(`Couldn't open sharing. Send them this link: ${url}`);
    }
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setSaid("Link copied.");
    } catch {
      setSaid(`Copy this link: ${url}`);
    }
  }

  const stop = () =>
    work("stop", async () => {
      await stopClubLink(club.id);
      setToken(null);
      setExpires(null);
      setSaid("The link has stopped working. Everyone already in the club stays.");
    });

  const rename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || name.trim() === club.name) return;
    work("rename", async () => {
      await renameClub(club.id, name);
      setSaid("Renamed.");
      onChanged();
    });
  };

  const remove = (p: ClubPerson) =>
    work(p.userId, async () => {
      await leaveClub(club.id, p.userId);
      setSaid(`${p.name} is out of the club, and their books are off its shelf. Make a new link if they still have the old one.`);
      onChanged();
    });

  const leave = () =>
    work("leave", async () => {
      await leaveClub(club.id);
      onGone(`You've left ${club.name}. Your books are off its shelf.`);
    });

  const end = () =>
    work("end", async () => {
      await deleteClub(club.id);
      onGone(`${club.name} has ended. Everyone's books are still on their own shelves.`);
    });

  const sorted = [...people].sort((a, b) => Number(b.isOrganiser) - Number(a.isOrganiser) || Number(b.userId === me) - Number(a.userId === me));
  const until = expires ? new Date(expires).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }) : null;
  const booksLine = (n: number) => (n === 0 ? "No books shared yet" : n === 1 ? "Shares 1 book" : `Shares ${n} books`);

  return (
    <Sheet open={open} onClose={onClose} title={organiser ? "Invite and manage" : "Who's in the club"}>
      <div className="flex flex-col gap-4">
        {organiser && trial ? <EmailFirst what="invite people to your Book Club" /> : null}
        {organiser && !trial ? (
          <>
            <p className="text-[15px] text-mute">
              Anyone with the link can join with their email. They see the books people choose to share here, and nothing else of anyone&apos;s
              home.
            </p>
            {full ? (
              <Notice tone="info">The club has {MAX_CLUB_PEOPLE} people, the most it can hold. Take someone out to make room.</Notice>
            ) : url ? (
              <div className="flex flex-col gap-2">
                <Button onClick={send} className="w-full">
                  <IconShare className="size-[18px]" /> Send the link
                </Button>
                <Button variant="ghost" onClick={copy} className="w-full">
                  <IconCopy className="size-[18px]" /> Copy the link
                </Button>
                {until ? <p className="text-[13.5px] text-mute">Works until {until}.</p> : null}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <Button onClick={newLink} busy={busy === "make"} className="w-full">
                  <IconLink className="size-[18px]" /> {expires ? "Make a new link" : "Make an invitation link"}
                </Button>
                {expires ? (
                  <p className="text-[13.5px] text-mute">
                    A link is out until {until}. For safety we don&apos;t keep a copy, so making a new one stops the old one.
                  </p>
                ) : (
                  <p className="text-[13.5px] text-mute">Links work for 7 days. You can stop one at any time.</p>
                )}
              </div>
            )}
            {expires ? (
              <Button variant="danger" onClick={stop} busy={busy === "stop"} className="self-start px-0">
                Stop the link
              </Button>
            ) : null}
            {full ? null : <PeopleYouKnow kind="club" targetId={club.id} open={open} />}
          </>
        ) : null}

        {said ? <Notice tone="info">{said}</Notice> : null}
        {error ? <Notice>{error}</Notice> : null}

        <section aria-labelledby="club-people" className="flex flex-col gap-2">
          <h3 id="club-people" className="font-display text-sm font-bold">
            In the club · {people.length}
          </h3>
          <ul className="overflow-hidden rounded-2xl border border-line bg-card">
            {sorted.map((p) => (
              <li key={p.userId} className="flex min-h-14 items-center gap-3 border-b border-line px-3 py-2 last:border-b-0">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-plum-bg font-display text-[14px] font-bold text-plum" aria-hidden="true">
                  {p.name.trim().charAt(0).toUpperCase() || "?"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{p.userId === me ? `${p.name} (you)` : p.name}</span>
                  <span className="block text-[13px] text-mute">
                    {p.isOrganiser ? "Organiser · " : ""}
                    {booksLine(p.books)}
                  </span>
                </span>
                {organiser && p.userId !== me ? (
                  <Button variant="quiet" onClick={() => remove(p)} busy={busy === p.userId} className="min-h-10 px-2 text-[14px]">
                    Remove
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        {organiser ? (
          <form onSubmit={rename} className="flex items-end gap-2">
            <Field label="Club name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="flex-1" required />
            <Button type="submit" variant="ghost" busy={busy === "rename"} disabled={!name.trim() || name.trim() === club.name}>
              Save
            </Button>
          </form>
        ) : null}

        <div className="flex flex-col items-start gap-1">
          <Button variant="danger" onClick={leave} busy={busy === "leave"} className="px-0">
            Leave this Book Club
          </Button>
          {organiser && people.length > 1 ? (
            <p className="text-[13px] text-mute">If you leave, the person who&apos;s been in longest runs the club.</p>
          ) : null}
          {organiser ? (
            ending ? (
              <div className="mt-2 flex w-full flex-col gap-2 rounded-2xl bg-sunk p-3">
                <p className="text-[14.5px]">
                  End {club.name} for everyone? The shared shelf goes, but every book stays on its own shelf at home.
                </p>
                <div className="flex gap-2">
                  <Button variant="ink" onClick={end} busy={busy === "end"}>
                    End the club
                  </Button>
                  <Button variant="quiet" onClick={() => setEnding(false)}>
                    Keep it
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="danger" onClick={() => setEnding(true)} className="px-0">
                End the club for everyone
              </Button>
            )
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}
