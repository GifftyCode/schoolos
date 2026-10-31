import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WeekGrid, type GridDay } from "./WeekGrid";
import { violations } from "@/test/axe";
import type { Lesson, Slot } from "@/types/timetable";

const slots: Slot[] = [
  { _id: "s1", name: "Period 1", kind: "lesson", startTime: "08:00", endTime: "08:40" },
  { _id: "s2", name: "Break", kind: "break", startTime: "08:40", endTime: "09:00" },
  { _id: "s3", name: "Period 2", kind: "lesson", startTime: "09:00", endTime: "09:40" },
];

const maths: Lesson = {
  entryId: "e1", dayOfWeek: 1, slot: slots[0]!,
  class: { _id: "c1", name: "Year 7 Gold" }, subject: { _id: "m", name: "Mathematics" },
  teacher: { _id: "t1", name: "Ade Teacher" }, room: { _id: "r1", name: "Room 1" }, cover: null,
};
const covered: Lesson = {
  ...maths, entryId: "e2", dayOfWeek: 2, slot: slots[2]!,
  cover: { _id: "x", substitute: { _id: "t2", name: "Bisi Teacher" }, reason: "Sick" },
};

const days: GridDay[] = [1, 2, 3, 4, 5].map((d) => ({
  dayOfWeek: d,
  lessons: [maths, covered].filter((l) => l.dayOfWeek === d),
}));

describe("WeekGrid", () => {
  it("renders a labelled table with days as columns and periods as rows", async () => {
    render(<main><WeekGrid caption="Timetable for Year 7 Gold" slots={slots} days={days} perspective="class" /></main>);
    const table = screen.getByRole("table", { name: "Timetable for Year 7 Gold" });
    const headers = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers.join(" ")).toMatch(/Monday.*Tuesday.*Wednesday.*Thursday.*Friday/);
    expect(within(table).getByRole("rowheader", { name: /Period 1 08:00–08:40/ })).toBeInTheDocument();
    expect(within(table).getAllByText("Break").length).toBeGreaterThan(0);
    expect(await violations()).toEqual([]);
  });

  it("shows the teacher to classes and the class to teachers", () => {
    const { rerender } = render(<WeekGrid caption="t" slots={slots} days={days} perspective="class" />);
    expect(screen.getAllByText("Ade Teacher").length).toBeGreaterThan(0);
    rerender(<WeekGrid caption="t" slots={slots} days={days} perspective="teacher" />);
    expect(screen.getAllByText("Year 7 Gold").length).toBeGreaterThan(0);
  });

  it("flags covered lessons", () => {
    render(<WeekGrid caption="t" slots={slots} days={days} perspective="teacher" />);
    expect(screen.getAllByText(/Cover: Bisi Teacher/).length).toBeGreaterThan(0);
  });

  it("makes empty cells addable only when an add handler is given", async () => {
    const onEmpty = vi.fn();
    const { rerender } = render(<WeekGrid caption="t" slots={slots} days={days} perspective="class" />);
    expect(screen.queryAllByRole("button", { name: /Add lesson/ })).toHaveLength(0);

    rerender(<WeekGrid caption="t" slots={slots} days={days} perspective="class" onEmptyClick={onEmpty} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Add lesson, Wednesday Period 1" })[0]!);
    expect(onEmpty).toHaveBeenCalledWith(expect.objectContaining({ dayOfWeek: 3 }), slots[0]);
  });

  it("opens an existing lesson for editing", async () => {
    const onLesson = vi.fn();
    render(<WeekGrid caption="t" slots={slots} days={days} perspective="class" onLessonClick={onLesson} />);
    await userEvent.click(screen.getAllByRole("button", { name: /Mathematics, Year 7 Gold, Monday Period 1\. Edit/ })[0]!);
    expect(onLesson).toHaveBeenCalledWith(maths);
  });

  it("explains an empty bell schedule instead of rendering an empty grid", () => {
    render(<WeekGrid caption="t" slots={[]} days={days} perspective="class" />);
    expect(screen.getByText(/No periods have been set up yet/)).toBeInTheDocument();
  });

  it("marks days outside any term", () => {
    const holiday = days.map((d) => ({ ...d, sub: "27 Dec", inSession: false, lessons: [] }));
    render(<WeekGrid caption="t" slots={slots} days={holiday} perspective="class" />);
    expect(screen.getAllByText(/no term/).length).toBeGreaterThan(0);
  });
});
