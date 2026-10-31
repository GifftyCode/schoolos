import { createContext } from "react";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export interface ThemeContextValue {
  /** What the user chose (may be "system"). */
  preference: ThemePreference;
  /** What is actually applied right now. */
  theme: ResolvedTheme;
  setPreference: (p: ThemePreference) => void;
  /** Flip between light and dark (leaves "system" mode). */
  toggle: () => void;
}

export const THEME_STORAGE_KEY = "ih-theme";

export const ThemeContext = createContext<ThemeContextValue | null>(null);
