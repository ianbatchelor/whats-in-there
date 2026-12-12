import type { JoinKind } from "@/lib/joinRequests";

/** Where to go once you've said yes. */
export function joinedHref(kind: JoinKind, targetId: string): string {
  const id = encodeURIComponent(targetId);
  switch (kind) {
    case "wish_list":
      return `/gift-list/?id=${id}`;
    case "place":
      return `/place/?id=${id}`;
    case "list":
      return `/my-list/?id=${id}`;
    case "club":
      return `/book-club/?id=${id}`;
  }
}

/** "Ian would like to share the Garage freezer with you." */
export function requestSentence(fromName: string, what: string): string {
  const first = fromName.trim().split(/\s+/)[0] || "Someone";
  return `${first} would like to share ${what} with you.`;
}

/** What the Share screen says after sending. */
export function sentNote(names: string[]): string {
  const n = names.map((x) => x.trim().split(/\s+/)[0] || x);
  const who = n.length === 1 ? n[0] : n.length === 2 ? `${n[0]} and ${n[1]}` : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
  return `Request sent to ${who}. They'll be asked whether they'd like to join.`;
}
