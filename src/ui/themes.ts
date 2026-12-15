/**
 * Paper and Solarized follow the phone or use a fixed mode. White and Black are fixed. Their
 * colours are token blocks in `theme.css` (`[data-theme="<id>"]`); this module names them for the
 * Settings screen, resolves a choice to one block and puts it on `<html>`.
 */
export type ThemeName = "paper" | "solarized" | "white" | "black";
export type SolarizedMode = "auto" | "light" | "dark";
/** The `data-theme` ids, one per token block. */
export type ThemeId = "paper-light" | "paper-dark" | "solarized-light" | "solarized-dark" | "white" | "black";

/** The person's choice: a theme, and for Solarized whether it follows the phone or keeps one variant. */
export interface ThemeChoice { theme: ThemeName; solarized: SolarizedMode }

export const PAPER: ThemeChoice = { theme: "paper", solarized: "auto" };
/** Recovery defaults for existing, damaged preferences. */
export const DEFAULT_CHOICE: ThemeChoice = { theme: "solarized", solarized: "auto" };

/** The Settings cards, in order. `faces` are the token blocks a card's swatch draws. */
export const THEMES: readonly { id: ThemeName; name: string; note: string; faces: readonly ThemeId[] }[] = [
  { id: "paper", name: "Paper", note: "Warm paper, fine rules and burnt orange.", faces: ["paper-light", "paper-dark"] },
  { id: "solarized", name: "Solarized", note: "Precision colours, easy on the eyes. Follows light and dark.", faces: ["solarized-light", "solarized-dark"] },
  { id: "white", name: "White", note: "Pure white, sharp ink, burnt orange.", faces: ["white"] },
  { id: "black", name: "Black", note: "True black for OLED, HN orange.", faces: ["black"] },
];

export const SOLARIZED_MODES: readonly { id: SolarizedMode; name: string }[] = [
  { id: "auto", name: "Auto" },
  { id: "light", name: "Light" },
  { id: "dark", name: "Dark" },
];

const isThemeName = (value: unknown): value is ThemeName => THEMES.some(theme => theme.id === value);
const isSolarizedMode = (value: unknown): value is SolarizedMode => SOLARIZED_MODES.some(mode => mode.id === value);

/** A stored choice over the default, field by field, so an older or damaged document never breaks the theme. */
export function mergeChoice(stored: unknown): ThemeChoice {
  const value = stored !== null && typeof stored === "object" ? stored as Record<string, unknown> : {};
  return {
    theme: isThemeName(value.theme) ? value.theme : DEFAULT_CHOICE.theme,
    solarized: isSolarizedMode(value.solarized) ? value.solarized : DEFAULT_CHOICE.solarized,
  };
}

export const sameChoice = (a: ThemeChoice, b: ThemeChoice) => a.theme === b.theme && a.solarized === b.solarized;
export const themeName = (theme: ThemeName) => THEMES.find(entry => entry.id === theme)?.name ?? THEMES[0].name;

/** Whether the phone is in dark mode; light when the question cannot be asked. */
export const systemDark = () => {
  try { return window.matchMedia("(prefers-color-scheme: dark)").matches; } catch { return false; }
};

/** The token block a choice shows: White and Black as named, Solarized by its mode and, for Auto, the phone. */
export function resolveTheme(choice: ThemeChoice, dark = systemDark()): ThemeId {
  if (choice.theme !== "solarized" && choice.theme !== "paper") return choice.theme;
  const variant = choice.solarized === "auto" ? (dark ? "dark" : "light") : choice.solarized;
  return `${choice.theme}-${variant}`;
}

export const schemeOf = (id: ThemeId): "light" | "dark" => (id === "paper-dark" || id === "solarized-dark" || id === "black" ? "dark" : "light");

/** A copy of the choice in browser storage, read before the first paint; applet storage stays the record. */
const KEY = "hn.theme.1";

/** The choice on the document now: the browser copy's until the stored settings load. */
let applied: ThemeChoice = PAPER;
export const appliedChoice = () => applied;

/** Sets the choice's token block and `color-scheme` on the document and keeps the browser copy. */
export function applyTheme(choice: ThemeChoice) {
  applied = choice;
  const id = resolveTheme(choice);
  const root = document.documentElement;
  root.dataset.theme = id;
  root.style.colorScheme = schemeOf(id);
  try { localStorage.setItem(KEY, JSON.stringify(choice)); } catch { /* storage unavailable: the stored settings apply after loading */ }
}

/** Applies the browser copy before React mounts, so the first frame is already in the person's theme. */
export function applyStoredTheme() {
  let stored: unknown = null;
  try { stored = JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { /* unreadable: the default */ }
  applyTheme(stored == null ? PAPER : mergeChoice(stored));
}

/** Calls `change` when the phone switches between light and dark. */
export function watchSystemScheme(change: () => void): () => void {
  try {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  } catch { return () => undefined; }
}
