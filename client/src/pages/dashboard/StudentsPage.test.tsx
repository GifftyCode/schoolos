import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import StudentsPage from "./StudentsPage";
import { studentApi } from "@/api/studentApi";

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" } }) }));
vi.mock("../../context/AuthContext", () => ({ useAuth: () => ({ user: { role: "admin" } }) }));

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(studentApi, "list").mockResolvedValue({
    data: { items: [{ _id: "s1", studentId: "STU-0001", yearGroup: "Year 7", boardingStatus: "day", status: "active", user: { firstName: "Ada", lastName: "Okafor", email: "ada@school.ng" } }], pagination: { total: 1, page: 1, limit: 20, totalPages: 1 } },
  } as never);
});

describe("StudentsPage", () => {
  it("links each student's name to their full profile", async () => {
    render(<MemoryRouter><StudentsPage /></MemoryRouter>);
    const link = await screen.findByRole("link", { name: "Ada Okafor" });
    expect(link).toHaveAttribute("href", "/dashboard/students/s1");
  });
});
