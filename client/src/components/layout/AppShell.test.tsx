import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppShell } from "./AppShell";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { violations } from "@/test/axe";
import type { User } from "@/types/auth";

const teacher: User = {
  _id: "1", firstName: "Tunde", lastName: "Ade", email: "tunde@school.ng", role: "teacher",
  isActive: true, isEmailVerified: true, createdAt: "2026-01-01",
};

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: teacher, logout: vi.fn(), booting: false }),
}));

function renderShell() {
  const qc = new QueryClient();
  return render(
    <ThemeProvider>
      <QueryClientProvider client={qc}>
        <TooltipProvider>
          <MemoryRouter initialEntries={["/dashboard/classes"]}>
            <Routes>
              <Route path="/dashboard" element={<AppShell />}>
                <Route path="classes" element={<h1>My classes page</h1>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

describe("AppShell", () => {
  it("renders role-specific navigation, the page, and passes axe", async () => {
    renderShell();
    expect(await screen.findByRole("heading", { name: "My classes page" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(nav).toHaveTextContent("My classes");
    expect(nav).toHaveTextContent("Assignments");
    expect(nav).not.toHaveTextContent("Settings");
    expect(nav).not.toHaveTextContent("Staff");
    expect(await violations()).toEqual([]);
  });

  it("marks the current page and offers a skip link", async () => {
    renderShell();
    await screen.findByRole("heading", { name: "My classes page" });
    expect(screen.getByRole("link", { name: "My classes" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute("href", "#main-content");
  });

  it("opens the command palette with Ctrl+K and lists only permitted pages", async () => {
    const user = userEvent.setup();
    renderShell();
    await screen.findByRole("heading", { name: "My classes page" });
    await user.keyboard("{Control>}k{/Control}");
    const dialog = await screen.findByRole("dialog", { name: /search and jump/i });
    expect(dialog).toHaveTextContent("Timetable");
    expect(dialog).not.toHaveTextContent("Settings");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
