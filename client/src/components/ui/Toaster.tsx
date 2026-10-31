import { Toaster as Sonner } from "sonner";
import { useTheme } from "@/theme/useTheme";

/** Themed, screen-reader-announced notifications. Mount once at the app root. */
export function Toaster() {
  const { theme } = useTheme();
  return (
    <Sonner
      theme={theme}
      position="top-right"
      closeButton
      style={
        {
          "--normal-bg": "var(--surface)",
          "--normal-text": "var(--fg)",
          "--normal-border": "var(--line)",
          "--success-bg": "var(--success-soft)",
          "--success-text": "var(--success)",
          "--success-border": "var(--line)",
          "--error-bg": "var(--danger-soft)",
          "--error-text": "var(--danger)",
          "--error-border": "var(--line)",
          fontFamily: "var(--font-sans)",
        } as React.CSSProperties
      }
    />
  );
}
