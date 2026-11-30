"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { useSession } from "@/lib/hooks/useSession";
import { isTrial } from "@/lib/account";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";

/** True while the person is trying the app without an account. */
export function useIsTrial(): boolean {
  const { session } = useSession();
  return isTrial(session);
}

/**
 * Turns a no-account trial into a proper account: the person gives an email, we email a code,
 * and once it's entered the same account carries on with the email added. Nothing moves, so
 * everything they've added stays exactly where it is.
 */
export function AddEmailForm({ onDone }: { onDone?: () => void }) {
  const [step, setStep] = useState<"email" | "code" | "done">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return setError("Enter a valid email address.");
    setBusy(true);
    const { error } = await supabase().auth.updateUser({ email: address });
    setBusy(false);
    if (error) {
      if (/already.*(registered|exists)|email_exists/i.test(error.message) || error.code === "email_exists") {
        return setError(
          `There's already an account for ${address}. Use another email, or delete this trial (Delete my account) and sign in with that email instead.`,
        );
      }
      return setError(friendlyError(error));
    }
    setEmail(address);
    setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const token = code.replace(/\D/g, "");
    if (token.length < 6) return setError("Enter the code from the email.");
    setBusy(true);
    const { error } = await supabase().auth.verifyOtp({ email, token, type: "email_change" });
    if (!error) await supabase().auth.refreshSession().catch(() => {});
    setBusy(false);
    if (error) return setError(friendlyError(error));
    setStep("done");
    onDone?.();
  }

  if (step === "done") return <Notice tone="success">Done. Your account is saved with {email}, and you can sign in with it on any phone or computer.</Notice>;

  return step === "email" ? (
    <form onSubmit={send} className="flex flex-col gap-3" noValidate>
      <Field
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        placeholder="you@example.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        hint="We'll email you a code. No password to remember."
      />
      {error ? <Notice>{error}</Notice> : null}
      <Button type="submit" busy={busy} className="w-full">
        Email me a code
      </Button>
    </form>
  ) : (
    <form onSubmit={verify} className="flex flex-col gap-3" noValidate>
      <Notice tone="info">We&apos;ve emailed a code to {email}. It can take a minute or two (check spam too).</Notice>
      <Field
        label="Code from the email"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={10}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        className="[&_input]:font-mono [&_input]:text-xl [&_input]:tracking-[0.3em]"
      />
      {error ? <Notice>{error}</Notice> : null}
      <Button type="submit" busy={busy} className="w-full">
        Save my account
      </Button>
      <div className="flex justify-between">
        <Button type="button" variant="quiet" className="px-0!" onClick={() => { setStep("email"); setCode(""); setError(null); }}>
          Use another email
        </Button>
        <Button type="button" variant="quiet" className="px-0!" onClick={() => send()} disabled={busy}>
          Send a new code
        </Button>
      </div>
    </form>
  );
}

/** Shown instead of a sharing screen while someone is trying the app without an account. */
export function EmailFirst({ what }: { what: string }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[15px] text-mute">
        To {what}, add your email first. Then the people you share with know who you are, and you can sign in on another phone
        without losing anything. Everything you&apos;ve added so far stays.
      </p>
      <AddEmailForm />
    </div>
  );
}
