import { supabase } from "@/lib/supabase/client";
import { isRepeat, type Repeat } from "@/lib/domain/jobs";
import type { ListEntry, ListKind, ListPerson, ListVisibility, OwnList } from "@/lib/domain/ownLists";

const BASE_COLUMNS = "id, owner, household_id, title, kind, visibility, created_at";
const LIST_COLUMNS = `${BASE_COLUMNS}, category`;

/** "No such column" (from Postgres, or PostgREST's schema cache): list pictures (20261127000001) aren't in the database yet. */
const noColumn = (e: unknown) => ["42703", "PGRST204"].includes((e as { code?: string } | null)?.code ?? "");
const BASE_ENTRY_COLUMNS = "id, list_id, text, note, added_by, added_at, done_at, done_by";
/** Repeating jobs and "I'll do it" (20261219000001); entries still load without them. */
const ENTRY_COLUMNS = `${BASE_ENTRY_COLUMNS}, repeat, claimed_by`;

function toList(r: Record<string, unknown>): OwnList {
  return {
    id: r.id as string,
    owner: r.owner as string,
    householdId: (r.household_id as string | null) ?? null,
    title: r.title as string,
    kind: r.kind as ListKind,
    visibility: r.visibility as ListVisibility,
    category: (r.category as string | null) ?? null,
    createdAt: r.created_at as string,
  };
}

function toEntry(r: Record<string, unknown>): ListEntry {
  return {
    id: r.id as string,
    listId: r.list_id as string,
    text: r.text as string,
    note: (r.note as string | null) ?? null,
    addedBy: (r.added_by as string | null) ?? null,
    addedAt: r.added_at as string,
    doneAt: (r.done_at as string | null) ?? null,
    doneBy: (r.done_by as string | null) ?? null,
    repeat: isRepeat(r.repeat as string | null) ? (r.repeat as ListEntry["repeat"]) : null,
    claimedBy: (r.claimed_by as string | null) ?? null,
  };
}

/** Every list the signed-in person can see. The database only ever returns those. */
export async function loadLists(): Promise<OwnList[]> {
  const read = (cols: string) => supabase().from("lists").select(cols).order("created_at");
  let { data, error } = await read(LIST_COLUMNS);
  // Until the pictures column is there, lists still load, just without pictures.
  if (noColumn(error)) ({ data, error } = await read(BASE_COLUMNS));
  if (error) throw error;
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(toList);
}

export async function loadList(id: string): Promise<OwnList | null> {
  const read = (cols: string) => supabase().from("lists").select(cols).eq("id", id).maybeSingle();
  let { data, error } = await read(LIST_COLUMNS);
  if (noColumn(error)) ({ data, error } = await read(BASE_COLUMNS));
  if (error) throw error;
  return data ? toList(data as unknown as Record<string, unknown>) : null;
}

/** Entries on several lists at once, for the Lists tab. */
export async function loadEntries(listIds: string[]): Promise<ListEntry[]> {
  if (listIds.length === 0) return [];
  const read = (cols: string) => supabase().from("list_entries").select(cols).in("list_id", listIds).order("added_at");
  let { data, error } = await read(ENTRY_COLUMNS);
  if (noColumn(error)) ({ data, error } = await read(BASE_ENTRY_COLUMNS));
  if (error) throw error;
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(toEntry);
}

export type ListSettings = {
  title: string;
  kind: ListKind;
  visibility: ListVisibility;
  householdId: string | null;
  /** The picture picked for the list, or null for none. */
  category: string | null;
};

const settingsRow = (s: ListSettings) => ({
  title: s.title.trim(),
  kind: s.kind,
  visibility: s.visibility,
  category: s.category,
  // Only a shared list belongs to a household, so a private one goes with you everywhere.
  household_id: s.visibility === "household" || s.visibility === "family" ? s.householdId : null,
});

/** Without the picture, for a database that hasn't had list pictures added yet. */
function withoutPicture(row: ReturnType<typeof settingsRow>) {
  const { category: _, ...rest } = row; // eslint-disable-line @typescript-eslint/no-unused-vars
  return rest;
}

export async function createList(s: ListSettings): Promise<string> {
  const insert = (row: object) => supabase().from("lists").insert(row).select("id").single();
  let { data, error } = await insert(settingsRow(s));
  if (noColumn(error)) ({ data, error } = await insert(withoutPicture(settingsRow(s))));
  if (error) throw error;
  return data!.id as string;
}

export async function updateList(id: string, s: ListSettings): Promise<void> {
  const update = (row: object) => supabase().from("lists").update(row).eq("id", id);
  let { error } = await update(settingsRow(s));
  if (noColumn(error)) ({ error } = await update(withoutPicture(settingsRow(s))));
  if (error) throw error;
}

export async function deleteList(id: string): Promise<void> {
  const { error } = await supabase().from("lists").delete().eq("id", id);
  if (error) throw error;
}

export async function addEntry(
  listId: string,
  text: string,
  note: string | null = null,
  doneAt: string | null = null,
  repeat: Repeat | null = null,
): Promise<void> {
  const row: Record<string, unknown> = { list_id: listId, text: text.trim(), note, done_at: doneAt };
  if (repeat) row.repeat = repeat;
  const { error } = await supabase().from("list_entries").insert(row);
  if (error) throw error;
}

/** Adds a whole pasted list in one go, one entry per thing. */
export async function addEntries(listId: string, texts: string[]): Promise<void> {
  const rows = texts.map((t) => ({ list_id: listId, text: t.trim().slice(0, 200) })).filter((r) => r.text);
  if (rows.length === 0) return;
  const { error } = await supabase().from("list_entries").insert(rows);
  if (error) throw error;
}

/** Repeating jobs on every list you can see, for the Season page. Empty until the database has them. */
export async function loadRepeatingJobs(): Promise<(ListEntry & { listTitle: string })[]> {
  const { data, error } = await supabase()
    .from("list_entries")
    .select(`${ENTRY_COLUMNS}, lists(title)`)
    .not("repeat", "is", null)
    .order("added_at");
  if (noColumn(error)) return [];
  if (error) throw error;
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => {
    const l = r.lists as { title?: string } | { title?: string }[] | null;
    const title = (Array.isArray(l) ? l[0]?.title : l?.title) ?? "";
    return { ...toEntry(r), listTitle: title };
  });
}

/** "I'll do it" (your own id) or "Not me" (null). */
export async function setClaim(id: string, userId: string | null): Promise<void> {
  const { error } = await supabase().from("list_entries").update({ claimed_by: userId }).eq("id", id);
  if (error) throw error;
}

/** Pick exactly who from home and family sees a group list. Returns how many are on it now. */
export async function setListPeople(listId: string, userIds: string[]): Promise<number> {
  const { data, error } = await supabase().rpc("set_list_people", { p_list: listId, p_users: userIds });
  if (error) throw error;
  return (data as number) ?? 0;
}

export async function setDone(id: string, done: boolean): Promise<void> {
  const { error } = await supabase()
    .from("list_entries")
    .update({ done_at: done ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw error;
}

/** Its words and note, and (for a job) when it comes round; undefined leaves that as it is. */
export async function updateEntry(id: string, text: string, note: string | null, repeat?: Repeat | null): Promise<void> {
  const row: Record<string, unknown> = { text: text.trim(), note };
  if (repeat !== undefined) row.repeat = repeat;
  const { error } = await supabase().from("list_entries").update(row).eq("id", id);
  if (error) throw error;
}

export async function removeEntries(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase().from("list_entries").delete().in("id", ids);
  if (error) throw error;
}

/** Names of everyone on the group lists you can see, owner included. */
export async function loadPeople(): Promise<ListPerson[]> {
  const { data, error } = await supabase().rpc("list_people");
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    listId: r.list_id as string,
    userId: r.user_id as string,
    name: r.display_name as string,
    isOwner: r.is_owner as boolean,
  }));
}

/** Makes it a group list with a fresh invitation link. Any earlier link stops working. */
export async function makeLink(listId: string): Promise<{ token: string; expiresAt: string }> {
  const { data, error } = await supabase().rpc("make_list_link", { p_list: listId });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as { token: string; expires_at: string };
  return { token: row.token, expiresAt: row.expires_at };
}

export async function stopLink(listId: string): Promise<void> {
  const { error } = await supabase().rpc("stop_list_link", { p_list: listId });
  if (error) throw error;
}

/** When the list's link runs out, or null if there isn't one. Owner only. */
export async function linkExpiry(listId: string): Promise<string | null> {
  const { data, error } = await supabase().rpc("list_link_status", { p_list: listId });
  if (error) throw error;
  return (data as string | null) ?? null;
}

export type InvitePreview = { title: string; ownerName: string; things: number; people: number };

/** What the invite page shows, signed in or not. Null for a wrong, stopped or expired link. */
export async function previewInvite(token: string): Promise<InvitePreview | null> {
  const { data, error } = await supabase().rpc("list_invite_preview", { p_token: token });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | undefined;
  return row ? { title: row.title as string, ownerName: row.owner_name as string, things: row.things as number, people: row.people as number } : null;
}

export async function joinList(token: string): Promise<string> {
  const { data, error } = await supabase().rpc("join_list", { p_token: token });
  if (error) throw error;
  return data as string;
}

/** Leave a group list, or (as its owner) take someone out of it. */
export async function removeMember(listId: string, userId: string): Promise<void> {
  const { error } = await supabase().from("list_members").delete().eq("list_id", listId).eq("user_id", userId);
  if (error) throw error;
}
