/** Small wrappers so a blocked or private-mode localStorage never breaks the app. */
export function readLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

export const KEYS = {
  household: "wit.household",
  presentsCircle: "wit.presentsCircle",
  pendingInvite: "wit.pendingInvite",
  lastPlace: "wit.lastPlace",
  searches: "wit.searches",
  accountDeleted: "wit.accountDeleted",
  aiConsent: "wit.aiConsent",
  // Renamed whenever cover choice changes, so covers already remembered are looked up again.
  covers: "wit.covers.en2",
  placeView: "wit.placeView",
  bookSort: "wit.bookSort",
  seasonDone: "wit.seasonDone",
  seasonSnooze: "wit.seasonSnooze",
  kindHint: "wit.kindHint",
  lastList: "wit.lastList",
  tips: "wit.tips",
  tipDay: "wit.tipDay",
  pushToken: "wit.pushToken",
  homeLayout: "wit.homeLayout",
  shopStore: "wit.shopStore",
  theme: "wit.theme",
} as const;
