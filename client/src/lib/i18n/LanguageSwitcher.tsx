import { Globe } from "lucide-react";
import { LANGUAGES, useI18n } from "./index";

/** A small language picker. Shows nothing if only one language is available. */
export function LanguageSwitcher() {
  const { lang, setLang, t } = useI18n();
  if (LANGUAGES.length < 2) return null;
  return (
    <label className="relative inline-flex h-10 items-center gap-1.5 rounded-control border border-line bg-surface px-2.5 text-sm text-fg-muted focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus">
      <Globe className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">{t("Language")}</span>
      <select value={lang} onChange={(e) => setLang(e.target.value)} className="cursor-pointer bg-transparent pr-1 text-sm text-fg outline-none">
        {LANGUAGES.map((l) => <option key={l.code} value={l.code} lang={l.code}>{l.native}</option>)}
      </select>
    </label>
  );
}
