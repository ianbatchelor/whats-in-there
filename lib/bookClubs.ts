import { supabase } from "@/lib/supabase/client";
import type { BookClub, CatalogueBook, ClubBook, ClubPerson, Loan, LoanStatus } from "@/lib/domain/bookClubs";
import { fieldPlaceType } from "@/lib/domain/itemFields";
import { loadPlaces } from "@/lib/household";
import { fromRow } from "@/lib/domain/itemDetails";

type Row = Record<string, unknown>;

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase().rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export async function loadClubs(): Promise<BookClub[]> {
  const rows = await call<Row[]>("my_book_clubs");
  return (rows ?? []).map((r) => ({
    id: r.id as string,
    name: r.name as string,
    isOrganiser: r.is_organiser === true,
    people: Number(r.people),
    books: Number(r.books),
    mine: Number(r.mine),
    joinedAt: r.joined_at as string,
  }));
}

export async function createClub(name: string): Promise<string> {
  return call<string>("create_book_club", { p_name: name.trim() });
}

export async function renameClub(id: string, name: string): Promise<void> {
  await call("rename_book_club", { p_club: id, p_name: name.trim() });
}

export async function deleteClub(id: string): Promise<void> {
  await call("delete_book_club", { p_club: id });
}

/** Leaves the club, or (organiser only) takes someone else out. */
export async function leaveClub(id: string, userId: string | null = null): Promise<void> {
  await call("leave_book_club", { p_club: id, p_user: userId });
}

export async function loadClubPeople(id: string): Promise<ClubPerson[]> {
  const rows = await call<Row[]>("book_club_people", { p_club: id });
  return (rows ?? []).map((r) => ({
    userId: r.user_id as string,
    name: r.display_name as string,
    isOrganiser: r.is_organiser === true,
    books: Number(r.books),
    joinedAt: r.joined_at as string,
  }));
}

export async function loadShelf(id: string): Promise<ClubBook[]> {
  const rows = await call<Row[]>("book_club_shelf", { p_club: id });
  return (rows ?? []).map((r) => ({
    itemId: r.item_id as string,
    title: r.title as string,
    author: (r.author as string | null) ?? null,
    genre: (r.genre as string | null) ?? null,
    isbn: (r.isbn as string | null) ?? null,
    coverId: r.cover_id == null ? null : Number(r.cover_id),
    sharedBy: r.shared_by as string,
    ownerName: r.owner_name as string,
    available: r.available !== false,
    rating: r.rating == null ? null : Number(r.rating),
    review: (r.review as string | null) ?? null,
    sharedAt: r.shared_at as string,
    myRequest: (r.my_request as string | null | undefined) ?? null,
    myStatus: r.my_status === "asked" || r.my_status === "yes" ? r.my_status : null,
    withMe: r.with_me === true,
    myPlace: r.my_place == null ? null : Number(r.my_place),
    waiting: Number(r.waiting ?? 0),
  }));
}

export async function askToBorrow(clubId: string, itemId: string, message: string | null): Promise<void> {
  await call("ask_to_borrow", { p_club: clubId, p_item: itemId, p_message: message?.trim() || null });
}

export async function cancelBorrow(requestId: string): Promise<void> {
  await call("cancel_borrow", { p_request: requestId });
}

export async function answerBorrow(requestId: string, yes: boolean): Promise<void> {
  await call("answer_borrow", { p_request: requestId, p_yes: yes });
}

export async function giveBack(requestId: string): Promise<void> {
  await call("give_back", { p_request: requestId });
}

/** The owner's side agrees the book is home. */
export async function confirmBack(requestId: string): Promise<void> {
  await call("confirm_back", { p_request: requestId });
}

/** The owner's side hasn't got it back yet: the borrower's "Given back" is undone. */
export async function notBackYet(requestId: string): Promise<void> {
  await call("not_back_yet", { p_request: requestId });
}

/** Requests and loans you're part of, on either side. Empty until borrowing is in the database. */
export async function loadLoans(): Promise<Loan[]> {
  const { data, error } = await supabase().rpc("my_loans");
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return [];
    throw error;
  }
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id as string,
    clubId: r.club_id as string,
    clubName: r.club_name as string,
    itemId: r.item_id as string,
    title: r.title as string,
    author: (r.author as string | null) ?? null,
    coverId: r.cover_id == null ? null : Number(r.cover_id),
    side: r.side === "borrower" ? "borrower" : "owner",
    otherName: r.other_name as string,
    message: (r.message as string | null) ?? null,
    status: r.status as LoanStatus,
    createdAt: r.created_at as string,
    answeredAt: (r.answered_at as string | null) ?? null,
    returnedAt: (r.returned_at as string | null) ?? null,
    lentOn: (r.lent_on as string | null) ?? null,
    givenBackAt: (r.given_back_at as string | null | undefined) ?? null,
    placeInLine: r.place_in_line == null ? null : Number(r.place_in_line),
    bookOut: r.book_out === true,
  }));
}

/** Which of these books are on the club's shelf already, and whether their review shows. */
export async function loadShared(clubId: string): Promise<Map<string, { sharedBy: string; shareReview: boolean }>> {
  const { data, error } = await supabase().from("book_club_books").select("item_id, shared_by, share_review").eq("club_id", clubId);
  if (error) throw error;
  return new Map((data ?? []).map((r) => [r.item_id as string, { sharedBy: r.shared_by as string, shareReview: r.share_review === true }]));
}

export async function shareBooks(clubId: string, itemIds: string[], shareReview = false): Promise<void> {
  if (itemIds.length === 0) return;
  await call("share_books", { p_club: clubId, p_items: itemIds, p_share_review: shareReview });
}

export async function unshareBooks(clubId: string, itemIds: string[]): Promise<void> {
  if (itemIds.length === 0) return;
  await call("unshare_books", { p_club: clubId, p_items: itemIds });
}

export async function makeClubLink(id: string): Promise<{ token: string; expiresAt: string }> {
  const rows = await call<Row[]>("make_book_club_link", { p_club: id });
  const r = rows?.[0];
  if (!r) throw new Error("not_found");
  return { token: r.token as string, expiresAt: r.expires_at as string };
}

export async function stopClubLink(id: string): Promise<void> {
  await call("stop_book_club_link", { p_club: id });
}

export async function clubLinkExpiry(id: string): Promise<string | null> {
  return (await call<string | null>("book_club_link_status", { p_club: id })) ?? null;
}

export type ClubInvite = { name: string; organiserName: string; books: number; people: number };

export async function previewClubInvite(token: string): Promise<ClubInvite | null> {
  const rows = await call<Row[]>("book_club_invite_preview", { p_token: token });
  const r = rows?.[0];
  return r ? { name: r.name as string, organiserName: r.organiser_name as string, books: Number(r.books), people: Number(r.people) } : null;
}

export async function joinClub(token: string): Promise<string> {
  return call<string>("join_book_club", { p_token: token });
}

/** A book on your own shelves, to pick from when sharing. */
export type MyBook = {
  id: string;
  title: string;
  author: string | null;
  coverId: number | null;
  shelf: string;
  lent: boolean;
  hasReview: boolean;
};

/**
 * Every book you can share: on the household's bookshelves (and boxes on them) that are everyone's
 * or yours. Someone else's shelf is theirs to share.
 */
export async function loadMyBooks(householdId: string, me?: string): Promise<MyBook[]> {
  const places = await loadPlaces(householdId);
  const byId = new Map(places.map((p) => [p.id, p]));
  const ownerOf = (p: (typeof places)[number]) => p.ownerId ?? (p.parentId ? byId.get(p.parentId)?.ownerId : null) ?? null;
  const shelves = places.filter((p) => fieldPlaceType(p.id, byId) === "bookshelf" && (!me || !ownerOf(p) || ownerOf(p) === me));
  if (shelves.length === 0) return [];
  const { data, error } = await supabase()
    .from("stock_items")
    .select("id, product_name, brand, location_id, lent_to, details")
    .in("location_id", shelves.map((s) => s.id))
    .eq("status", "in_stock")
    .order("product_name")
    .limit(5000);
  if (error) throw error;
  return (data ?? []).map((r) => {
    const d = fromRow(r.details);
    return {
      id: r.id as string,
      title: r.product_name as string,
      author: (r.brand as string | null) ?? null,
      coverId: d.coverId ?? null,
      shelf: byId.get(r.location_id as string)?.name ?? "",
      lent: r.lent_to != null,
      hasReview: d.rating != null || !!d.review,
    };
  });
}

/** Books in all your clubs that aren't yours. Empty when you're in none (or before this is in the database). */
export async function loadCatalogue(): Promise<CatalogueBook[]> {
  const { data, error } = await supabase().rpc("book_club_catalogue");
  if (error) return [];
  return ((data ?? []) as Row[]).map((r) => ({
    clubId: r.club_id as string,
    clubName: r.club_name as string,
    itemId: r.item_id as string,
    title: r.title as string,
    author: (r.author as string | null) ?? null,
    isbn: (r.isbn as string | null) ?? null,
    ownerName: r.owner_name as string,
    available: r.available !== false,
  }));
}
