"use client";

import { useSyncExternalStore } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase/client";
import { readThemeChoice, saveThemeChoice, THEME_CHOICES, type ThemeChoice } from "@/lib/theme";
import { IconMoon, IconPhone, IconSun } from "@/components/ui/icons";

function subscribe(onChange: () => void) {
  window.addEventListener("wit-theme", onChange);
  return () => window.removeEventListener("wit-theme", onChange);
}

const ICONS = { light: IconSun, dark: IconMoon, system: IconPhone } as const;

/**
 * Light, Dark or Match phone, just for this app. Takes effect straight away and is kept on this
 * device; it's also saved with the account, so a new phone or a fresh sign-in starts with it.
 */
export function AppearanceChoice({ session }: { session?: Session | null }) {
  const choice = useSyncExternalStore(subscribe, readThemeChoice, () => "system" as ThemeChoice);

  function pick(next: ThemeChoice) {
    saveThemeChoice(next);
    if (session) supabase().auth.updateUser({ data: { theme: next } }).catch(() => {});
  }

  return (
    <section aria-labelledby="appearance-h" className="flex flex-col gap-2 rounded-2xl border border-line bg-card px-4 py-3.5 shadow-[var(--shadow-card)]">
      <div>
        <h2 id="appearance-h" className="font-semibold">
          Appearance
        </h2>
        <p className="text-[13.5px] text-mute">Just for this app. Your phone&rsquo;s own setting stays as it is.</p>
      </div>
      <div role="radiogroup" aria-labelledby="appearance-h" className="grid grid-cols-3 gap-1 rounded-xl bg-sunk p-1">
        {THEME_CHOICES.map((c) => {
          const on = c.value === choice;
          const Icon = ICONS[c.value];
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => pick(c.value)}
              className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[13.5px] font-semibold transition ${
                on ? "bg-go text-on-go shadow-[var(--shadow-card)]" : "text-mute hover:text-fg"
              }`}
            >
              <Icon className="size-[18px]" />
              {c.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
