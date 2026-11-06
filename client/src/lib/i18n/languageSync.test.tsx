import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const setUser = vi.fn();
let user: { _id: string; language?: string } | null = { _id: "u1", language: "fr" };
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user, setUser }) }));
const setLanguage = vi.fn().mockResolvedValue({ data: { user: { _id: "u1", language: "en" } } });
vi.mock("@/api/authApi", () => ({ authApi: { setLanguage: (l: string) => setLanguage(l) } }));

import { I18nProvider } from "./index";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { LanguageSync } from "./LanguageSync";

const mount = () => render(<I18nProvider><LanguageSync /><LanguageSwitcher /></I18nProvider>);

describe("language follows the account", () => {
  beforeEach(() => { localStorage.clear(); setUser.mockClear(); setLanguage.mockClear(); user = { _id: "u1", language: "fr" }; });

  it("applies the language saved on the account when they sign in", async () => {
    mount();
    await waitFor(() => expect(screen.getByLabelText("Langue")).toHaveValue("fr"));
    expect(setLanguage).not.toHaveBeenCalled();
  });
  it("saves a change made while signed in", async () => {
    mount();
    await waitFor(() => expect(screen.getByLabelText("Langue")).toHaveValue("fr"));
    await userEvent.selectOptions(screen.getByLabelText("Langue"), "en");
    await waitFor(() => expect(setLanguage).toHaveBeenCalledWith("en"));
    expect(setUser).toHaveBeenCalled();
  });
  it("saves nothing when nobody is signed in", async () => {
    user = null;
    mount();
    await userEvent.selectOptions(screen.getByLabelText("Language"), "fr");
    expect(setLanguage).not.toHaveBeenCalled();
  });
});
