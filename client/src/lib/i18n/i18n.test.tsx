import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, beforeEach } from "vitest";
import { I18nProvider, translate, useT, LANGUAGES } from "./index";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { fr } from "./fr";

function Hello() { const t = useT(); return <p>{t("Attendance")} · {t("Not translated yet")}</p>; }

describe("interface language", () => {
  beforeEach(() => localStorage.clear());

  it("falls back to English for anything untranslated", () => {
    expect(translate("fr", "Not translated yet")).toBe("Not translated yet");
    expect(translate("xx", "Attendance")).toBe("Attendance");
  });
  it("fills in {values}", () => {
    expect(translate("en", "{n} waiting", { n: 3 })).toBe("3 waiting");
  });
  it("switches language, remembers it and sets <html lang>", async () => {
    render(<I18nProvider><LanguageSwitcher /><Hello /></I18nProvider>);
    expect(screen.getByText(/Attendance/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Language"), "fr");
    expect(screen.getByText(/Présence · Not translated yet/)).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("fr");
    expect(localStorage.getItem("ih-lang")).toBe("fr");
  });
  it("French keeps the same fill-ins as English where it uses them", () => {
    for (const [en, tr] of Object.entries(fr)) {
      const a = (en.match(/\{\w+\}/g) ?? []).sort().join(), b = (tr.match(/\{\w+\}/g) ?? []).sort().join();
      expect(b, en).toBe(a);
    }
    expect(LANGUAGES.map((l) => l.code)).toContain("fr");
  });
});

describe("shared components translate their own text", () => {
  it("buttons, alerts, select options, field labels and dialogs follow the language", async () => {
    const { Button } = await import("@/components/ui/Button");
    const { Alert } = await import("@/components/ui/Alert");
    const { SelectField } = await import("@/components/ui/SelectField");
    localStorage.setItem("ih-lang", "fr");
    render(
      <I18nProvider>
        <Button>Cancel</Button>
        <Alert type="info">Try again</Alert>
        <SelectField label="Date" defaultValue=""><option value="">All terms</option><option value="x">Term 1</option></SelectField>
      </I18nProvider>
    );
    expect(screen.getByRole("button", { name: "Annuler" })).toBeInTheDocument();
    expect(screen.getByText("Réessayer")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Tous les trimestres" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Term 1" })).toBeInTheDocument(); // data stays as written
    expect(screen.getByLabelText("Date")).toBeInTheDocument();
  });
});
