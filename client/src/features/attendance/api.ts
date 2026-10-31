import { api } from "@/api/axios";
import type { ApiResponse } from "@/types/api";
import type { Lesson } from "@/types/timetable";

export type AttendanceStatus = "present" | "late" | "absent" | "excused";

export interface MyLesson extends Lesson {
  /** Someone else is taking this lesson today (cover arranged). */
  coveredAway: boolean;
  marked: { total: number; absent: number; late: number } | null;
}

export interface SheetRow {
  studentId: string;
  studentCode: string;
  name: string;
  status: AttendanceStatus | null;
  remarks: string;
}

const unwrap = <T>(p: Promise<{ data: ApiResponse<T> }>) => p.then((r) => r.data.data);

export interface LessonRef {
  classId: string;
  subjectId: string;
  slotId: string;
  date: string;
}

export const lessonAttendanceApi = {
  lessons: (date: string) =>
    unwrap<{ date: string; canMark: boolean; lessons: MyLesson[] }>(api.get("/attendance/lessons", { params: { date } })),
  sheet: (ref: LessonRef) => unwrap<{ sheet: SheetRow[] }>(api.get("/attendance/subject", { params: ref })).then((d) => d.sheet),
  mark: (ref: LessonRef, entries: { studentId: string; status: AttendanceStatus; remarks?: string }[]) =>
    api.post("/attendance/subject", { ...ref, entries }),
};
