"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { loadMembers, loadMemberships, loadPlaces, pickCurrent, type Member, type Membership, type Place } from "@/lib/household";
import { placeLabel } from "@/lib/domain/places";
import { coalesce } from "@/lib/coalesce";

/**
 * The signed-in person's current household, its members and places, kept live.
 * Sends people with no household to /welcome/, unless `optional` (screens that also work without one,
 * such as group lists for friends who only joined a list).
 */
export function useHousehold(session: Session, { optional = false }: { optional?: boolean } = {}) {
  const router = useRouter();
  const [current, setCurrent] = useState<Membership | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  /** True once we know whether there's a household (current is then set, or null for none). */
  const [ready, setReady] = useState(false);

  const refreshPlaces = useCallback(async (householdId: string) => {
    try {
      setPlaces(await loadPlaces(householdId));
      setVersion((v) => v + 1);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const memberships = await loadMemberships(session.user.id);
        if (!active) return;
        const chosen = pickCurrent(memberships);
        if (!chosen) {
          if (optional) return setReady(true);
          return router.replace("/welcome/");
        }
        // Set first, so screens start loading their own lists alongside the places.
        setCurrent(chosen);
        // The first load doesn't bump `version`: screens already load their lists when `current`
        // arrives, and a bump here made every screen load them a second time on opening.
        const [m, p] = await Promise.all([loadMembers(chosen.householdId), loadPlaces(chosen.householdId)]);
        if (active) {
          setMembers(m);
          setPlaces(p);
          setReady(true);
        }
      } catch (e) {
        if (active) setError(friendlyError(e));
      }
    })();
    return () => {
      active = false;
    };
  }, [session.user.id, router, refreshPlaces, optional]);

  // Live updates: another household member adds a place or changes stock. A burst of changes
  // (twenty things added from one photo) reloads once, not once per thing.
  useEffect(() => {
    if (!current) return;
    const reload = coalesce(() => refreshPlaces(current.householdId));
    const channel = supabase()
      .channel(`household:${current.householdId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "storage_locations", filter: `household_id=eq.${current.householdId}` }, reload)
      .on("postgres_changes", { event: "*", schema: "public", table: "stock_items", filter: `household_id=eq.${current.householdId}` }, reload)
      .subscribe();
    return () => {
      reload.cancel();
      supabase().removeChannel(channel);
    };
  }, [current, refreshPlaces]);

  const names = useMemo(() => new Map(members.map((m) => [m.userId, m.displayName])), [members]);
  // Names here read "Blue box, in Garage" for boxes, since they're shown next to things from anywhere.
  const placeById = useMemo(() => {
    const raw = new Map((places ?? []).map((p) => [p.id, p]));
    return new Map((places ?? []).map((p) => [p.id, { ...p, name: placeLabel(p, raw) }]));
  }, [places]);
  const me = members.find((m) => m.userId === session.user.id);

  return {
    current,
    ready,
    members,
    places,
    names,
    placeById,
    me,
    error,
    setError,
    /** Increments whenever places or stock change, so screens can reload their own lists. */
    version,
    refresh: () => (current ? refreshPlaces(current.householdId) : Promise.resolve()),
  };
}
