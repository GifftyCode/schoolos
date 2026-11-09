import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ClinicHome, GateHome, LibraryHome, StoresHome, TransportHome } from "./DepartmentHomes";
import { violations } from "@/test/axe";
import type { ClinicDashboard, GateDashboard, LibraryDashboard, StoresDashboard, TransportDashboard } from "@/types/dashboard";

const wrap = (ui: React.ReactNode) => render(<MemoryRouter><main>{ui}</main></MemoryRouter>);

describe("Library home", () => {
  const base: LibraryDashboard = { kind: "library", library: { titles: 1200, copies: 2400, onLoan: 87, overdue: 5, dueToday: 12, unpaidFines: 4500, reservations: 3, readyForPickup: 2 } };
  it("shows the desk numbers and what to chase", async () => {
    wrap(<LibraryHome data={base} />);
    expect(screen.getByText("87")).toBeInTheDocument();
    expect(screen.getByText("Chase these first")).toBeInTheDocument();
    expect(screen.getByText(/2 reserved books ready for pickup/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the library desk" })).toHaveAttribute("href", "/dashboard/library");
    expect(await violations()).toEqual([]);
  });
  it("is calm when nothing is overdue", () => {
    wrap(<LibraryHome data={{ ...base, library: { ...base.library, overdue: 0, unpaidFines: 0, readyForPickup: 0, reservations: 0 } }} />);
    expect(screen.getByText("All returned on time")).toBeInTheDocument();
    expect(screen.getByText("0 reservations")).toBeInTheDocument();
  });
});

describe("Sick bay home", () => {
  const base: ClinicDashboard = { kind: "clinic", clinic: { visitsToday: 4, visitsThisWeek: 19, sentHomeToday: 1, stockAlerts: 2, alerts: [{ id: "a", name: "Paracetamol", kind: "low", quantity: 5, unit: "tablets", reorderLevel: 20 }, { id: "b", name: "Amoxicillin", kind: "expiry", date: "2026-11-10", daysLeft: 4 }] } };
  it("lists medicine that is low or about to expire", async () => {
    wrap(<ClinicHome data={base} />);
    expect(screen.getByText("Low: 5 tablets left")).toBeInTheDocument();
    expect(screen.getByText("Expires in 4 days")).toBeInTheDocument();
    expect(screen.getByText("19 in the last 7 days")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });
  it("says so when stock is fine", () => {
    wrap(<ClinicHome data={{ ...base, clinic: { ...base.clinic, stockAlerts: 0, alerts: [] } }} />);
    expect(screen.getByText("Nothing needs attention.")).toBeInTheDocument();
    expect(screen.getByText("Stock is fine")).toBeInTheDocument();
  });
});

describe("Stores home", () => {
  const base: StoresDashboard = { kind: "stores", stores: { items: 240, stockValue: 3_400_000, lowStock: 1, low: [{ id: "i", name: "Chalk", quantity: 2, unit: "boxes", reorderLevel: 10 }], pendingRequests: 3, warrantyExpiring: 1, warranties: [{ id: "w", tag: "AST-1", name: "Projector", date: "2026-11-20", daysLeft: 14 }] } };
  it("shows what to reorder, who's waiting, and warranties ending", async () => {
    wrap(<StoresHome data={base} />);
    expect(screen.getByText("Chalk")).toBeInTheDocument();
    expect(screen.getByText("2 boxes left (reorder at 10)")).toBeInTheDocument();
    expect(screen.getByText("Staff are waiting for supplies")).toBeInTheDocument();
    expect(screen.getByText("14 days")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });
});

describe("School bus home", () => {
  const base: TransportDashboard = { kind: "transport", transport: { vehicles: 6, routes: 8, seats: 212, expiring: 2, needsAttention: 1, today: [{ id: "t1", route: "Lekki Route", direction: "morning", status: "in_progress", boarded: 18, total: 24 }, { id: "t2", route: "Ajah Route", direction: "morning", status: "completed", boarded: 20, total: 20 }] } };
  it("shows routes needing cover, expiring papers and today's runs", async () => {
    wrap(<TransportHome data={base} />);
    expect(screen.getByText("Fix before the next run")).toBeInTheDocument();
    expect(screen.getByText("18 of 24 on board")).toBeInTheDocument();
    expect(screen.getByText("in progress")).toBeInTheDocument();
    expect(await violations()).toEqual([]);
  });
  it("says when no trips have started", () => {
    wrap(<TransportHome data={{ ...base, transport: { ...base.transport, today: [], needsAttention: 0 } }} />);
    expect(screen.getByText("No trips have been started today.")).toBeInTheDocument();
    expect(screen.getByText("All routes covered")).toBeInTheDocument();
  });
});

describe("Gate home", () => {
  const base: GateDashboard = { kind: "gate", gate: { onSite: 4, expected: 3, leftToday: 9, unlisted: 1, stale: 0, next: [{ id: "v1", name: "Mrs Bello", purpose: "delivery", organisation: "Books Ltd", expectedAt: new Date().toISOString() }] } };
  it("shows who is here, who is expected, and flags collections by people not on the list", async () => {
    wrap(<GateHome data={base} />);
    expect(screen.getByText("Mrs Bello")).toBeInTheDocument();
    expect(screen.getByText("Today: check these were confirmed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the gate desk" })).toHaveAttribute("href", "/dashboard/visitors");
    expect(await violations()).toEqual([]);
  });
  it("is calm when there is nothing to check", () => {
    wrap(<GateHome data={{ ...base, gate: { ...base.gate, unlisted: 0, next: [] } }} />);
    expect(screen.getByText("None today")).toBeInTheDocument();
    expect(screen.getByText("Nobody else is expected today.")).toBeInTheDocument();
  });
});
