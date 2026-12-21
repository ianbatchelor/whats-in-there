"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { AuthGate } from "@/components/AuthGate";
import { isTrial } from "@/lib/account";
import { supabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { familiesOf, loadMemberships, rememberHousehold } from "@/lib/household";
import { KEYS, readLocal } from "@/lib/storage";
import { loadLists } from "@/lib/ownLists";
import { loadSharedWithMe, type SharedPlace } from "@/lib/sharedPlaces";
import { AuthFrame } from "@/components/AuthFrame";
import { Field } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { IconChevronLeft } from "@/components/ui/icons";
import { looksLikeEmailName, suggestedHouseholdName, tidyEmailName } from "@/lib/domain/names";

export default function WelcomePage() {
  return <AuthGate>{(session) => <Welcome session={session} />}</AuthGate>;
}

function Welcome({ session }: { session: Session }) {
  const router = useRouter();
  const [name, setName] = useState("");
  /** Null until typed in: until then it follows the name ("Nina's home"). */
  const [household, setHousehold] = useState<string | null>(null);
  const householdName = household ?? suggestedHouseholdName(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Someone who joined a friend's group list has lists before they have a home.
  const [hasLists, setHasLists] = useState(false);
  // Someone who's family in another household (presents only) before they have a home of their own.
  const [family, setFamily] = useState<string | null>(null);
  // Someone let into a single place (a parent's garage freezer) before they have a home of their own.
  const [shared, setShared] = useState<SharedPlace[]>([]);

  useEffect(() => {
    const pending = readLocal(KEYS.pendingInvite);
    if (pending) {
      router.replace(`/invite/?token=${encodeURIComponent(pending)}`);
      return;
    }
    supabase()
      .from("profiles")
      .select("display_name")
      .eq("user_id", session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!data || isTrial(session)) return;
        const saved = data.display_name as string;
        // Until they choose one, the name is the start of their email: "nina" becomes "Nina".
        setName((n) => n || (looksLikeEmailName(saved, session.user.email) ? tidyEmailName(saved) : saved));
      });
    loadMemberships(session.user.id)
      .then((m) => setFamily(familiesOf(m)[0]?.name ?? null))
      .catch(() => {});
    loadLists()
      .then((l) => setHasLists(l.length > 0))
      .catch(() => {});
    loadSharedWithMe()
      .then(setShared)
      .catch(() => {});
  }, [router, session]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    // Someone trying it without an account needn't give a name (they can add one later, before sharing).
    const guest = isTrial(session);
    if (!name.trim() && !guest) return setError("Tell us what to call you.");
    setBusy(true);
    const sb = supabase();
    const { error: pErr } = name.trim()
      ? await sb.from("profiles").update({ display_name: name.trim().slice(0, 60) }).eq("user_id", session.user.id)
      : { error: null };
    if (pErr) {
      setBusy(false);
      return setError(friendlyError(pErr));
    }
    const { data, error: hErr } = await sb.rpc("create_household", { p_name: householdName.trim() || "Our home" });
    setBusy(false);
    if (hErr) return setError(friendlyError(hErr));
    rememberHousehold(data as string);
    router.replace("/");
  }

  return (
    <AuthFrame>
      <div className="rise flex flex-col gap-2">
        <h1 className="font-serif text-[2.1rem] leading-[1.05] font-semibold tracking-[-0.015em] text-forest">Welcome in</h1>
        <p className="text-mute">Set up your household. You can invite everyone else in a moment.</p>
      </div>
      {shared.length > 0 || family || hasLists ? (
        <Link href="/" className="flex min-h-11 items-center gap-1.5 self-start text-[14px] font-semibold text-leaf">
          <IconChevronLeft className="size-4" /> Back to what&apos;s shared with you
        </Link>
      ) : null}
      <form onSubmit={create} className="flex flex-col gap-4">
        <Field
          label={isTrial(session) ? "Your name (optional)" : "Your name"}
          autoComplete="given-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
        />
        <Field
          label="Household name"
          value={householdName}
          onChange={(e) => setHousehold(e.target.value)}
          maxLength={80}
          hint="Everyone you invite sees this name."
        />
        {error ? <Notice>{error}</Notice> : null}
        <Button type="submit" busy={busy} className="w-full">
          Create household
        </Button>
      </form>
      <div className="rounded-[var(--radius-card)] border-2 border-dashed border-line bg-sunk/40 p-4 text-sm text-mute">
        <strong className="text-fg">Joining someone else?</strong> Open the invitation link they sent you on this phone and
        you&apos;ll go straight in.
      </div>
    </AuthFrame>
  );
}
