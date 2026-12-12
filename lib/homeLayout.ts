"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { KEYS, readLocal, writeLocal } from "@/lib/storage";
import { EMPTY_LAYOUT, readLayout, type HomeLayout } from "@/lib/domain/homeLayout";

/**
 * Your Home layout, kept with your account so it's the same on the web and the phone. A copy on
 * the device means Home draws in your order straight away, before the saved one arrives.
 */

function cached(userId: string): HomeLayout {
  try {
    const raw = readLocal(`${KEYS.homeLayout}:${userId}`);
    return raw ? readLayout(JSON.parse(raw)) : EMPTY_LAYOUT;
  } catch {
    return EMPTY_LAYOUT;
  }
}

function cache(userId: string, layout: HomeLayout) {
  writeLocal(`${KEYS.homeLayout}:${userId}`, JSON.stringify(layout));
}

export async function loadHomeLayout(userId: string): Promise<HomeLayout | null> {
  const { data, error } = await supabase().from("user_settings").select("home").eq("user_id", userId).maybeSingle();
  // Before the settings table exists (or offline), the copy on this device is used.
  if (error) return null;
  return data ? readLayout(data.home) : EMPTY_LAYOUT;
}

export async function saveHomeLayout(userId: string, layout: HomeLayout): Promise<void> {
  cache(userId, layout);
  const { error } = await supabase().from("user_settings").upsert({ user_id: userId, home: layout }, { onConflict: "user_id" });
  if (error) throw error;
}

export function useHomeLayout(userId: string) {
  const [layout, setLayout] = useState<HomeLayout>(() => (typeof window === "undefined" ? EMPTY_LAYOUT : cached(userId)));

  useEffect(() => {
    let live = true;
    loadHomeLayout(userId).then((saved) => {
      if (!live || !saved) return;
      cache(userId, saved);
      setLayout(saved);
    });
    return () => {
      live = false;
    };
  }, [userId]);

  /** Shows the change at once and saves it; if saving fails, the change still holds on this device. */
  const save = useCallback(
    async (next: HomeLayout) => {
      setLayout(next);
      try {
        await saveHomeLayout(userId, next);
        return true;
      } catch {
        return false;
      }
    },
    [userId],
  );

  return { layout, save };
}
