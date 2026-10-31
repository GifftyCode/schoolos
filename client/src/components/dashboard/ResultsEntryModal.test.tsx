import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ResultsEntryModal } from "./ResultsEntryModal";
import { assessmentApi } from "@/api/assessmentApi";

let role = "teacher";
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { role } }) }));

const sheet = (status: string, moderationNote = "") => ({
  data: {
    status, moderationNote, maxScore: 100, totalStudents: 2,
    sheet: [
      { studentId: "s1", studentCode: "STU-1", name: "Ada Okafor", score: 80, comment: "", rank: 1 },
      { studentId: "s2", studentCode: "STU-2", name: "Tunde Bello", score: null, comment: "", rank: null },
    ],
  },
});
const open = async (status: string, note = "") => {
  vi.spyOn(assessmentApi, "getResultsSheet").mockResolvedValue(sheet(status, note));
  render(<ResultsEntryModal assessmentId="a1" onClose={() => {}} />);
  await screen.findByText("Ada Okafor");
};
beforeEach(() => { role = "teacher"; vi.restoreAllMocks(); });

describe("ResultsEntryModal workflow states", () => {
  it("lets a teacher edit and submit while marks are open, and shows why it was returned", async () => {
    await open("open", "Zainab's paper is missing");
    expect(screen.getByText("Returned for changes")).toBeInTheDocument();
    expect(screen.getByText("Zainab's paper is missing")).toBeInTheDocument();
    expect(screen.getByLabelText("Score for Ada Okafor")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Save results" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit for moderation" })).toBeInTheDocument();
  });

  it("saves then submits, so unsaved edits are never left behind", async () => {
    const enter = vi.spyOn(assessmentApi, "enterResults").mockResolvedValue({} as never);
    const submit = vi.spyOn(assessmentApi, "submit").mockResolvedValue({} as never);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await open("open");
    await userEvent.click(screen.getByRole("button", { name: "Submit for moderation" }));
    await waitFor(() => expect(submit).toHaveBeenCalledWith("a1"));
    expect(enter).toHaveBeenCalledWith("a1", [{ studentId: "s1", score: 80, comment: "" }]);
    expect(enter.mock.invocationCallOrder[0]!).toBeLessThan(submit.mock.invocationCallOrder[0]!);
  });

  it("locks a teacher out once submitted", async () => {
    await open("submitted");
    expect(screen.getByLabelText("Score for Ada Okafor")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save results" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit for moderation" })).not.toBeInTheDocument();
    expect(screen.getByText(/locked until leadership approves or returns/)).toBeInTheDocument();
  });

  it("lets leadership correct submitted marks but not submit them", async () => {
    role = "admin";
    await open("submitted");
    expect(screen.getByLabelText("Score for Ada Okafor")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Save results" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit for moderation" })).not.toBeInTheDocument();
  });

  it("makes published results read-only for everyone", async () => {
    role = "admin";
    await open("published");
    expect(screen.getByLabelText("Score for Ada Okafor")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save results" })).not.toBeInTheDocument();
    expect(screen.getByText(/unpublish from Exams/)).toBeInTheDocument();
  });
});
