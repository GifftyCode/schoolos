import { useEffect, useRef } from "react";
import { authApi } from "@/api/authApi";
import { useAuth } from "@/context/AuthContext";
import { useI18n } from "./index";

/**
 * Keeps the chosen language with the person, not just the browser: signing in applies the language saved on their
 * account, and changing it while signed in saves it back. Renders nothing.
 */
export function LanguageSync() {
  const { user, setUser } = useAuth();
  const { lang, setLang } = useI18n();
  const applied = useRef<string | null>(null); // the person we've already applied a language for

  useEffect(() => {
    if (!user) { applied.current = null; return; }
    if (applied.current !== user._id) {
      applied.current = user._id;
      if (user.language && user.language !== lang) setLang(user.language);
      return;
    }
    if (user.language !== lang) {
      void authApi.setLanguage(lang).then((r) => setUser(r.data.user)).catch(() => { /* kept on this device; saved next time */ });
    }
  }, [user, lang, setLang, setUser]);

  return null;
}
