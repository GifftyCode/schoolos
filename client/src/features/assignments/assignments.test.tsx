import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MAX_BYTES, validateFiles, formatSize } from "./files";
import { FilePicker } from "./FilePicker";
import { FileList } from "./FileList";
import { violations } from "@/test/axe";
import StudentAssignmentsView from "@/pages/dashboard/StudentAssignmentsView";
import { SubmissionsReviewModal } from "@/components/dashboard/SubmissionsReviewModal";
import { assignmentApi } from "@/api/assignmentApi";
import * as download from "@/lib/download";

const file = (name: string, type: string, size = 1000) => {
  const f = new File(["x"], name, { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
};

describe("validateFiles", () => {
  it("accepts documents, photos and office files within the limits", () => {
    expect(validateFiles([file("a.pdf", "application/pdf"), file("b.jpg", "image/jpeg"), file("c.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")])).toBeNull();
    expect(validateFiles([file("notes.txt", "")])).toBeNull(); // browsers sometimes omit the type for .txt
  });
  it("explains each way a file can be rejected", () => {
    expect(validateFiles([file("big.pdf", "application/pdf", MAX_BYTES + 1)])).toMatch(/big\.pdf is over 10 MB/);
    expect(validateFiles([file("empty.pdf", "application/pdf", 0)])).toMatch(/empty\.pdf is empty/);
    expect(validateFiles([file("tool.exe", "application/x-msdownload")])).toMatch(/tool\.exe isn't a type we accept/);
    expect(validateFiles([file("a.zip", "application/zip")])).toMatch(/isn't a type we accept/);
  });
  it("counts files that are already attached toward the limit of five", () => {
    const three = [1, 2, 3].map((n) => file(`${n}.pdf`, "application/pdf"));
    expect(validateFiles(three, 2)).toBeNull();
    expect(validateFiles(three, 3)).toMatch(/up to 5 files/);
  });
  it("formats sizes", () => {
    expect([0, 400, 2500, 1_500_000].map(formatSize)).toEqual(["", "1 KB", "3 KB", "1.5 MB"]);
  });
});

function Harness({ already = 0 }: { already?: number }) {
  const [files, setFiles] = useState<File[]>([]);
  return <main><FilePicker files={files} onChange={setFiles} alreadyAttached={already} /></main>;
}

describe("FilePicker", () => {
  it("lists chosen files, lets you remove them, and passes axe", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.upload(screen.getByLabelText("Attach files"), [file("one.pdf", "application/pdf"), file("two.png", "image/png")]);
    const list = screen.getByRole("list", { name: "Files to upload" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(await violations()).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Remove one.pdf" }));
    expect(within(screen.getByRole("list", { name: "Files to upload" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("refuses a bad file with a clear reason and keeps the earlier choices", async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<Harness />);
    await user.upload(screen.getByLabelText("Attach files"), file("good.pdf", "application/pdf"));
    await user.upload(screen.getByLabelText("Attach files"), file("virus.exe", "application/x-msdownload"));
    expect(await screen.findByRole("alert")).toHaveTextContent("virus.exe isn't a type we accept");
    expect(within(screen.getByRole("list", { name: "Files to upload" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("disables choosing once the limit is reached", async () => {
    render(<Harness already={5} />);
    expect(screen.getByRole("button", { name: /Choose files/ })).toBeDisabled();
  });
});

describe("FileList", () => {
  it("downloads through the authenticated API", async () => {
    const spy = vi.spyOn(download, "downloadFile").mockResolvedValue();
    const user = userEvent.setup();
    render(<FileList files={[{ _id: "f1", fileName: "worksheet.pdf", size: 52000 }]} pathFor={(id) => `/assignments/a1/attachments/${id}`} />);
    await user.click(screen.getByRole("button", { name: "Download worksheet.pdf" }));
    expect(spy).toHaveBeenCalledWith("/assignments/a1/attachments/f1", undefined, "worksheet.pdf");
  });

  it("only offers removal when allowed", () => {
    const { rerender } = render(<FileList files={[{ _id: "f1", fileName: "a.pdf" }]} pathFor={() => "/x"} />);
    expect(screen.queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
    rerender(<FileList files={[{ _id: "f1", fileName: "a.pdf" }]} pathFor={() => "/x"} onRemove={() => {}} />);
    expect(screen.getByRole("button", { name: "Remove a.pdf" })).toBeInTheDocument();
  });
});

const assignment = {
  _id: "a1", title: "Fractions worksheet", instructions: "Do questions 1-10", maxScore: 20, allowLateSubmission: true,
  dueDate: new Date(Date.now() + 3 * 86400000).toISOString(), subject: { name: "Mathematics" }, class: { name: "Year 7 Gold" },
  attachments: [{ _id: "t1", fileName: "fractions.pdf", size: 120000 }],
};

describe("student submitting an assignment", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(assignmentApi, "list").mockResolvedValue({ data: { items: [{ ...assignment, mySubmission: { status: "pending", score: null } }] } });
    vi.spyOn(assignmentApi, "get").mockResolvedValue({ data: { assignment } });
  });
  const open = async (existing: unknown = null) => {
    vi.spyOn(assignmentApi, "mySubmission").mockResolvedValue({ data: { submission: existing } });
    const user = userEvent.setup();
    render(<StudentAssignmentsView />);
    await user.click(await screen.findByRole("button", { name: /Fractions worksheet/ }));
    return { user, dialog: await screen.findByRole("dialog", { name: "Fractions worksheet" }) };
  };

  it("shows the teacher's materials for download", async () => {
    const { dialog } = await open();
    expect(within(dialog).getByRole("button", { name: "Download fractions.pdf" })).toBeInTheDocument();
  });

  it("sends plain JSON for a text-only answer", async () => {
    const submit = vi.spyOn(assignmentApi, "submit").mockResolvedValue({ data: { submission: { _id: "s1", files: [] } } });
    const { user, dialog } = await open();
    await user.type(within(dialog).getByLabelText("Your response"), "Half of ten is five");
    await user.click(within(dialog).getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(submit).toHaveBeenCalled());
    expect(submit.mock.calls[0]![1]).toEqual({ content: "Half of ten is five", resourceUrl: undefined });
  });

  it("sends multipart with the files when attaching work", async () => {
    const submit = vi.spyOn(assignmentApi, "submit").mockResolvedValue({ data: { submission: { _id: "s1", files: [] } } });
    const { user, dialog } = await open();
    await user.upload(within(dialog).getByLabelText("Attach your work (optional)"), file("answers.png", "image/png"));
    await user.click(within(dialog).getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(submit).toHaveBeenCalled());
    const form = submit.mock.calls[0]![1] as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect((form.getAll("files")[0] as File).name).toBe("answers.png");
    expect(form.has("keepFileIds")).toBe(false); // earlier files all kept by default
  });

  it("tells the server which earlier files to keep when one is removed", async () => {
    const submit = vi.spyOn(assignmentApi, "submit").mockResolvedValue({ data: { submission: { _id: "s1", files: [] } } });
    const { user, dialog } = await open({
      _id: "s1", student: "stu1", content: "v1", resourceUrl: "", isLate: false, score: null, submittedAt: new Date().toISOString(),
      files: [{ _id: "f1", fileName: "one.pdf", size: 1000 }, { _id: "f2", fileName: "two.pdf", size: 1000 }],
    });
    await user.click(within(dialog).getByRole("button", { name: "Remove two.pdf" }));
    await user.click(within(dialog).getByRole("button", { name: "Resubmit" }));
    await waitFor(() => expect(submit).toHaveBeenCalled());
    const form = submit.mock.calls[0]![1] as FormData;
    expect(JSON.parse(String(form.get("keepFileIds")))).toEqual(["f1"]);
  });

  it("locks graded work", async () => {
    const { dialog } = await open({ _id: "s1", student: "stu1", score: 15, feedback: "Well done", files: [] });
    expect(within(dialog).getByText(/can no longer be changed/)).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Submit|Resubmit/ })).not.toBeInTheDocument();
  });
});

describe("teacher reviewing submissions", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(assignmentApi, "get").mockResolvedValue({ data: { assignment: { ...assignment, attachments: [{ _id: "t1", fileName: "fractions.pdf", size: 1000 }] } } });
    vi.spyOn(assignmentApi, "listSubmissions").mockResolvedValue({
      data: {
        maxScore: 20,
        roster: [{
          studentId: "stu1", studentCode: "STU-1", name: "Ada Okafor",
          submission: { content: "See attached", resourceUrl: "", isLate: false, score: null, files: [{ _id: "f1", fileName: "ada-homework.pdf", size: 5000 }] },
        }],
      },
    });
  });

  it("manages the assignment's materials and uploads new ones", async () => {
    const add = vi.spyOn(assignmentApi, "addAttachments").mockResolvedValue({ data: { attachments: [{ _id: "t1", fileName: "fractions.pdf" }, { _id: "t2", fileName: "extra.pdf" }] } });
    const remove = vi.spyOn(assignmentApi, "removeAttachment").mockResolvedValue({ data: { attachments: [] } });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    render(<SubmissionsReviewModal assignmentId="a1" onClose={() => {}} />);
    const section = await screen.findByRole("region", { name: "Assignment materials" });
    expect(await within(section).findByRole("button", { name: "Download fractions.pdf" })).toBeInTheDocument();

    await user.upload(within(section).getByLabelText("Add files"), file("extra.pdf", "application/pdf"));
    await user.click(within(section).getByRole("button", { name: "Upload 1 file" }));
    await waitFor(() => expect(add).toHaveBeenCalledWith("a1", [expect.objectContaining({ name: "extra.pdf" })]));
    expect(await within(section).findByRole("button", { name: "Download extra.pdf" })).toBeInTheDocument();

    await user.click(within(section).getByRole("button", { name: "Remove fractions.pdf" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("a1", "t1"));
  });

  it("shows a student's uploaded files when grading, downloaded from that student's path", async () => {
    const spy = vi.spyOn(download, "downloadFile").mockResolvedValue();
    const user = userEvent.setup();
    render(<SubmissionsReviewModal assignmentId="a1" onClose={() => {}} />);
    await user.click(await screen.findByRole("button", { name: "Grade" }));
    await user.click(await screen.findByRole("button", { name: "Download ada-homework.pdf" }));
    expect(spy).toHaveBeenCalledWith("/assignments/a1/submissions/stu1/files/f1", undefined, "ada-homework.pdf");
  });
});
