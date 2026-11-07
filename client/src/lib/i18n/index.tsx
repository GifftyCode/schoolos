import { Children, cloneElement, createContext, Fragment, isValidElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { fr } from "./fr";
import { setUiLanguage } from "@/lib/region";
import type { Language, Messages } from "./types";

/**
 * Interface language. The English text on screen is the key, so a screen can be translated one string at a time
 * and anything not yet translated simply stays in English. To add a language: a new file like fr.ts, then a line here.
 */
export const LANGUAGES: Language[] = [
  { code: "en", name: "English", native: "English" },
  { code: "fr", name: "French", native: "Français" },
];
const CATALOGS: Record<string, Messages> = { fr };
const KEY = "ih-lang";

function initial(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && LANGUAGES.some((l) => l.code === saved)) return saved;
  } catch { /* storage unavailable */ }
  const nav = typeof navigator !== "undefined" ? navigator.language?.slice(0, 2) : "en";
  return LANGUAGES.some((l) => l.code === nav) && nav !== "en" ? nav : "en";
}

interface Ctx { lang: string; setLang: (code: string) => void; t: (text: string, vars?: Record<string, string | number>) => string }

// Without a provider (tests, isolated components) text simply stays English.
const I18nContext = createContext<Ctx>({ lang: "en", setLang: () => {}, t: (s, v) => translate("en", s, v) });

let currentLang = "en";
/** Translate outside React (plain helper functions), in the language currently shown. */
// eslint-disable-next-line react-refresh/only-export-components
export const tNow = (text: string, vars?: Record<string, string | number>): string => translate(currentLang, text, vars);

/** Translate a text with {name}-style fill-ins, outside React. */
export function translate(lang: string, text: string, vars?: Record<string, string | number>): string {
  const out = CATALOGS[lang]?.[text] ?? text;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : out;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState(() => { const l = initial(); setUiLanguage(l); currentLang = l; return l; });
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = useCallback((code: string) => {
    setUiLanguage(code);
    currentLang = code;
    setLangState(code);
    try { localStorage.setItem(KEY, code); } catch { /* the choice just won't be remembered */ }
  }, []);
  const t = useCallback((text: string, vars?: Record<string, string | number>) => translate(lang, text, vars), [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useI18n = (): Ctx => useContext(I18nContext);
/**
 * Translates the plain text inside a piece of JSX (a button's label, an alert's message, the options of a select),
 * keeping icons and other elements as they are. Text that isn't in the catalogue stays as written.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useTNode(): (node: ReactNode) => ReactNode {
  const t = useT();
  return useCallback((node: ReactNode) =>
    Children.map(node, (child) => {
      if (typeof child !== "string") return child;
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(child);
      return m && m[2] ? m[1] + t(m[2]) + m[3] : child;
    }), [t]);
}

/** Like `t`, but the fill-ins can be elements (for example a bold receipt number) instead of plain text. */
// eslint-disable-next-line react-refresh/only-export-components
export function useRichT(): (text: string, parts: Record<string, ReactNode>) => ReactNode {
  const t = useT();
  return useCallback((text, parts) =>
    t(text).split(/(\{\w+\})/).map((piece, i) => {
      const key = /^\{(\w+)\}$/.exec(piece)?.[1];
      return <Fragment key={i}>{key && key in parts ? parts[key] : piece}</Fragment>;
    }), [t]);
}
// eslint-disable-next-line react-refresh/only-export-components
export const useT = (): Ctx["t"] => useContext(I18nContext).t;
