import { supabase } from "@/lib/supabase/client";

/** What can be shared with someone you know: a present list, a place, a group list or a Book Club. */
export type JoinKind = "wish_list" | "place" | "list" | "club";

/** Postgres/PostgREST: the function isn't there (the app can ship before its database change). */
function missingFunction(error: { code?: string } | null): boolean {
  return error?.code === "PGRST202" || error?.code === "42883";
}

export type KnownPerson = { userId: string; name: string; asked: boolean };

/** People you already share something with who aren't in this thing yet. */
export async function loadPeopleToAsk(kind: JoinKind, targetId: string): Promise<KnownPerson[]> {
  const { data, error } = await supabase().rpc("people_to_ask", { p_kind: kind, p_target: targetId });
  if (missingFunction(error)) return [];
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ userId: r.user_id as string, name: r.name as string, asked: r.asked === true }));
}

/** Sends each of them a "Join?" request. Returns how many went. */
export async function askToJoin(kind: JoinKind, targetId: string, userIds: string[]): Promise<number> {
  const { data, error } = await supabase().rpc("ask_to_join", { p_kind: kind, p_target: targetId, p_users: userIds });
  if (error) throw error;
  return (data as number) ?? 0;
}

export async function cancelJoinRequest(kind: JoinKind, targetId: string, userId: string): Promise<void> {
  const { error } = await supabase().rpc("cancel_join_request", { p_kind: kind, p_target: targetId, p_user: userId });
  if (error) throw error;
}

export type JoinRequest = { id: string; kind: JoinKind; targetId: string; fromName: string; what: string; createdAt: string };

/** Requests waiting for your answer. */
export async function loadMyJoinRequests(): Promise<JoinRequest[]> {
  const { data, error } = await supabase().rpc("my_join_requests");
  if (missingFunction(error)) return [];
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    kind: r.kind as JoinKind,
    targetId: r.target_id as string,
    fromName: r.from_name as string,
    what: r.what as string,
    createdAt: r.created_at as string,
  }));
}

export async function answerJoinRequest(id: string, yes: boolean): Promise<string> {
  const { data, error } = await supabase().rpc("answer_join_request", { p_request: id, p_yes: yes });
  if (error) throw error;
  return data as string;
}
