import { useState } from "react";
import { Coffee, Megaphone, Plus, UserRoundCheck, Utensils } from "lucide-react";
import { cn } from "@/lib/cn";
import { DAY_LABELS, type Lesson, type Slot } from "@/types/timetable";

export interface GridDay {
  dayOfWeek: number;
  /** Secondary label, e.g. "27 Oct". */
  sub?: string;
  isToday?: boolean;
  /** False for days outside any term (holidays). */
  inSession?: boolean;
  /** Shown instead of "no term", e.g. the holiday's name. */
  note?: string;
  lessons: Lesson[];
}

interface WeekGridProps {
  slots: Slot[];
  days: GridDay[];
  /** Whose view: a class sees the teacher; a teacher sees the class. */
  perspective: "class" | "teacher";
  onLessonClick?: (lesson: Lesson) => void;
  /** When set, empty lesson cells become "add" buttons. */
  onEmptyClick?: (day: GridDay, slot: Slot) => void;
  caption: string;
}

const KIND_ICON = { break: Coffee, lunch: Utensils, assembly: Megaphone, lesson: Coffee } as const;
const lessonAt = (day: GridDay, slot: Slot) => day.lessons.find((l) => l.slot._id === slot._id);

function LessonCard({
  lesson, perspective, onClick,
}: { lesson: Lesson; perspective: "class" | "teacher"; onClick?: (l: Lesson) => void }) {
  const covered = lesson.cover;
  const second = perspective === "class" ? (covered?.substitute?.name ?? lesson.teacher?.name) : lesson.class.name;
  const body = (
    <>
      <span className="block truncate text-sm font-semibold text-fg">{lesson.subject.name}</span>
      <span className="block truncate text-xs text-fg-muted">{second}</span>
      {lesson.room && <span className="block truncate text-xs text-fg-subtle">{lesson.room.name}</span>}
      {covered && (
        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-warning-soft px-1.5 py-0.5 text-[0.6875rem] font-medium text-warning">
          <UserRoundCheck className="h-3 w-3" aria-hidden="true" />
          {perspective === "class" ? "Cover" : `Cover: ${covered.substitute?.name ?? "—"}`}
        </span>
      )}
    </>
  );
  const cls = cn(
    "block w-full rounded-control border-l-[3px] bg-sunken px-2.5 py-2 text-left",
    covered ? "border-warning" : "border-accent"
  );
  return onClick ? (
    <button
      type="button"
      onClick={() => onClick(lesson)}
      className={cn(cls, "transition-colors hover:bg-line")}
      aria-label={`${lesson.subject.name}, ${lesson.class.name}, ${DAY_LABELS[lesson.dayOfWeek]} ${lesson.slot.name}. Edit`}
    >
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function SlotLabel({ slot }: { slot: Slot }) {
  return (
    <>
      <span className="block text-sm font-medium text-fg">{slot.name}</span>{" "}
      <span className="block text-xs tabular-nums text-fg-subtle">{slot.startTime}–{slot.endTime}</span>
    </>
  );
}

export function WeekGrid({ slots, days, perspective, onLessonClick, onEmptyClick, caption }: WeekGridProps) {
  const todayIdx = days.findIndex((d) => d.isToday);
  const [selected, setSelected] = useState(todayIdx >= 0 ? days[todayIdx]!.dayOfWeek : (days[0]?.dayOfWeek ?? 1));
  const mobileDay = days.find((d) => d.dayOfWeek === selected) ?? days[0];

  if (slots.length === 0) {
    return <p className="rounded-card border border-dashed border-line-strong p-8 text-center text-sm text-fg-muted">No periods have been set up yet. Add the school's bell schedule first.</p>;
  }

  const empty = (day: GridDay, slot: Slot) =>
    onEmptyClick ? (
      <button
        type="button"
        onClick={() => onEmptyClick(day, slot)}
        className="group flex h-full min-h-14 w-full items-center justify-center rounded-control border border-dashed border-line text-fg-subtle transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-strong"
        aria-label={`Add lesson, ${DAY_LABELS[day.dayOfWeek]} ${slot.name}`}
      >
        <Plus className="h-4 w-4 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true" />
      </button>
    ) : null;

  return (
    <>
      {/* Desktop: full grid */}
      <div className="hidden overflow-x-auto rounded-card border border-line bg-surface shadow-soft md:block" tabIndex={0} role="region" aria-label={caption}>
        <table className="w-full min-w-[44rem] table-fixed border-collapse">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line bg-sunken/70">
              <th scope="col" className="w-32 px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-fg-subtle">Period</th>
              {days.map((d) => (
                <th key={d.dayOfWeek} scope="col" className={cn("px-2 py-3 text-left", d.isToday && "bg-accent-soft")}>
                  <span className={cn("block text-sm font-semibold", d.isToday ? "text-accent-strong" : "text-fg")}>{DAY_LABELS[d.dayOfWeek]}</span>
                  {d.sub && <span className="block text-xs font-normal text-fg-subtle">{d.sub}{d.inSession === false ? ` · ${d.note ?? "no term"}` : ""}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slots.map((slot) =>
              slot.kind !== "lesson" ? (
                <tr key={slot._id} className="border-b border-line last:border-0">
                  <th scope="row" className="px-3 py-2 text-left align-middle"><SlotLabel slot={slot} /></th>
                  <td colSpan={days.length} className="px-3 py-2 text-center text-xs uppercase tracking-widest text-fg-subtle">
                    {(() => { const Icon = KIND_ICON[slot.kind]; return <Icon className="mr-1.5 inline h-3.5 w-3.5 align-text-bottom" aria-hidden="true" />; })()}
                    {slot.name}
                  </td>
                </tr>
              ) : (
                <tr key={slot._id} className="border-b border-line last:border-0">
                  <th scope="row" className="px-3 py-2 text-left align-top"><SlotLabel slot={slot} /></th>
                  {days.map((d) => {
                    const lesson = lessonAt(d, slot);
                    return (
                      <td key={d.dayOfWeek} className={cn("p-1.5 align-top", d.isToday && "bg-accent-soft/40", d.inSession === false && "bg-sunken/50")}>
                        {lesson ? <LessonCard lesson={lesson} perspective={perspective} onClick={onLessonClick} /> : d.inSession === false ? null : empty(d, slot)}
                      </td>
                    );
                  })}
                </tr>
              )
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile: one day at a time */}
      <div className="md:hidden">
        <div role="tablist" aria-label="Day of the week" className="mb-3 flex gap-1.5 overflow-x-auto">
          {days.map((d) => (
            <button
              key={d.dayOfWeek}
              role="tab"
              type="button"
              aria-selected={d.dayOfWeek === selected}
              onClick={() => setSelected(d.dayOfWeek)}
              className={cn(
                "shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                d.dayOfWeek === selected ? "border-primary bg-primary text-primary-fg" : "border-line bg-surface text-fg-muted",
                d.isToday && d.dayOfWeek !== selected && "border-accent text-accent-strong"
              )}
            >
              {DAY_LABELS[d.dayOfWeek]!.slice(0, 3)}
            </button>
          ))}
        </div>
        {mobileDay && (
          <ul className="space-y-2" aria-label={`${DAY_LABELS[mobileDay.dayOfWeek]} timetable`}>
            {mobileDay.inSession === false && <li className="rounded-card border border-dashed border-line-strong p-4 text-center text-sm text-fg-muted">{mobileDay.note ? `No school: ${mobileDay.note}` : "No school this day."}</li>}
            {mobileDay.inSession !== false &&
              slots.map((slot) => {
                const lesson = lessonAt(mobileDay, slot);
                return (
                  <li key={slot._id} className="flex gap-3">
                    <div className="w-20 shrink-0 pt-2"><SlotLabel slot={slot} /></div>
                    <div className="min-w-0 flex-1">
                      {slot.kind !== "lesson" ? (
                        <p className="py-2 text-xs uppercase tracking-widest text-fg-subtle">{slot.name}</p>
                      ) : lesson ? (
                        <LessonCard lesson={lesson} perspective={perspective} onClick={onLessonClick} />
                      ) : (
                        empty(mobileDay, slot) ?? <p className="py-2 text-sm text-fg-subtle">Free</p>
                      )}
                    </div>
                  </li>
                );
              })}
          </ul>
        )}
      </div>
    </>
  );
}
