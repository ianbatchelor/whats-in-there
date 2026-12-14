"use client";

import { useEffect } from "react";
import { isConfigured } from "@/lib/config";
import { supabase } from "@/lib/supabase/client";
import { applyTheme, hasLocalThemeChoice, isThemeChoice, readThemeChoice, saveThemeChoice } from "@/lib/theme";

/**
 * Keeps the app's look in step: applies the saved choice on start (and to the phone's status bar),
 * follows the phone as it switches when the choice is "Match phone", and on a device with no
 * choice of its own yet, picks up the one saved with the account.
 */
export function ThemeWatcher() {
  useEffect(() => {
    applyTheme(readThemeChoice());
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (readThemeChoice() === "system") applyTheme("system");
    };
    mq.addEventListener("change", onChange);

    let unsub: (() => void) | undefined;
    if (isConfigured) {
      const { data } = supabase().auth.onAuthStateChange((_event, session) => {
        const saved = session?.user.user_metadata?.theme;
        if (isThemeChoice(saved) && !hasLocalThemeChoice()) saveThemeChoice(saved);
      });
      unsub = () => data.subscription.unsubscribe();
    }
    return () => {
      mq.removeEventListener("change", onChange);
      unsub?.();
    };
  }, []);
  return null;
}
