import { describe, it, expect } from "vitest";
import { ordinal, overallOf, rankStudents, subjectAverages, toPercentage } from "../utils/reportCardMath.js";

const bands = [
  { grade: "A", minScore: 70, maxScore: 100, remark: "Excellent" },
  { grade: "B", minScore: 60, maxScore: 69.9, remark: "Good" },
  { grade: "F", minScore: 0, maxScore: 59.9, remark: "Fail" },
];
const subj = (id, name) => ({ _id: id, name, code: name.slice(0, 3).toUpperCase() });
const assess = (id, subject, maxScore, weight, name = id) => ({ _id: id, subject, name, type: "exam", maxScore, weight });
const scores = (o) => new Map(Object.entries(o).map(([k, v]) => [k, { score: v }]));

describe("subjectAverages", () => {
  const maths = subj("m", "Mathematics");
  const english = subj("e", "English");

  it("weights assessments and normalises percentages by their own maximum", () => {
    const a = [assess("ca", maths, 20, 40), assess("exam", maths, 60, 60)];
    const { subjects, overallAverage } = subjectAverages(a, scores({ ca: 15, exam: 45 }), bands); // 75% and 75%
    expect(subjects[0].average).toBe(75);
    expect(subjects[0].grade.grade).toBe("A");
    expect(overallAverage).toBe(75);
  });

  it("only counts what has been entered (a missing exam doesn't count as zero)", () => {
    const a = [assess("ca", maths, 20, 40), assess("exam", maths, 60, 60)];
    const { subjects } = subjectAverages(a, scores({ ca: 10 }), bands);
    expect(subjects[0].average).toBe(50);
    expect(subjects[0].assessments.find((x) => x.name === "exam").score).toBeNull();
  });

  it("averages subjects equally for the overall figure and sorts them by name", () => {
    const a = [assess("m1", maths, 100, 100), assess("e1", english, 100, 100)];
    const { subjects, overallAverage } = subjectAverages(a, scores({ m1: 90, e1: 60 }), bands);
    expect(subjects.map((s) => s.name)).toEqual(["English", "Mathematics"]);
    expect(overallAverage).toBe(75);
  });

  it("gives a null average (not zero) for a subject with no marks", () => {
    const { subjects, overallAverage } = subjectAverages([assess("m1", maths, 100, 100)], new Map(), bands);
    expect(subjects[0].average).toBeNull();
    expect(subjects[0].grade).toBeNull();
    expect(overallAverage).toBeNull();
  });
});

describe("ranking", () => {
  it("shares positions on ties (1,1,3) and skips students with no average", () => {
    const { position, ranked } = rankStudents(new Map([["a", 80], ["b", 80], ["c", 70], ["d", null]]));
    expect(position.get("a")).toBe(1);
    expect(position.get("b")).toBe(1);
    expect(position.get("c")).toBe(3);
    expect(position.has("d")).toBe(false);
    expect(ranked).toBe(3);
  });
  it("formats ordinals including the teens", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(
      ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th"]
    );
  });
  it("rounds to one decimal", () => {
    expect(toPercentage(2, 3)).toBe(66.7);
    expect(overallOf([{ average: 70 }, { average: 71 }, { average: null }])).toBe(70.5);
  });
});
