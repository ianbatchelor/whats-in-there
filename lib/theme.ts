import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import { KEYS, readLocal, writeLocal } from "@/lib/storage";

/** Light, Dark, or follow the phone's own setting ("system"). Chosen in the app, kept on this device. */
export type ThemeChoice = "light" | "dark" | "system";

export const THEME_CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Match phone" },
];

const BG = { light: "#f7f3eb", dark: "#0e1814" } as const;

export function isThemeChoice(v: unknown): v is ThemeChoice {
  return v === "light" || v === "dark" || v === "system";
}

export function readThemeChoice(): ThemeChoice {
  const v = readLocal(KEYS.theme);
  return isThemeChoice(v) ? v : "system";
}

/** True once this device has a choice of its own (so an account's saved choice shouldn't override it). */
export function hasLocalThemeChoice(): boolean {
  return isThemeChoice(readLocal(KEYS.theme));
}

function systemDark(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveTheme(choice: ThemeChoice): "light" | "dark" {
  return choice === "system" ? (systemDark() ? "dark" : "light") : choice;
}

/** Paint the page in the chosen look: the data-theme attribute, the browser bar colour, the phone's status bar. */
export function applyTheme(choice: ThemeChoice): void {
  const mode = resolveTheme(choice);
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", BG[mode]));
  if (Capacitor.isNativePlatform()) {
    // Style.Dark means light text, for a dark background.
    StatusBar.setStyle({ style: mode === "dark" ? Style.Dark : Style.Light }).catch(() => {});
  }
}

export function saveThemeChoice(choice: ThemeChoice): void {
  writeLocal(KEYS.theme, choice);
  applyTheme(choice);
  window.dispatchEvent(new CustomEvent("wit-theme", { detail: choice }));
}
