# PROJECT STATE — Ivory Hall School Platform

Last updated: Feature 8 (Finance: fee structures, invoices, payments) complete, not yet live-tested. Recovered from a sandbox environment reset mid-build — see note below.
Working directory in the build environment: `/home/claude/school-platform`
Git: 20 commits so far (`git log --oneline` to see history — note commit
messages got simplified when the project was pushed to a real GitHub repo
partway through; the detailed history above this point reflects the
original build commits before that).

## Note: environment reset recovery

Partway through Feature 8, the sandbox this gets built in was reset and
lost its filesystem. Nothing was actually lost — every zip handed over
included full git history, and the last one (through the grading bands
fix) was re-uploaded and restored successfully. The Finance backend that
existed only in the lost session was rebuilt from scratch (same code,
re-typed) and is now safely committed. If this happens again: just
re-upload your most recent zip and ask to continue — the git history in
it is the real source of truth, this file is a summary layered on top.

## How to resume this project (fresh chat or Claude Code)

1. Download/clone the repo (see "How to get this code" below).
2. Read this whole file before touching anything.
3. Tell Claude: "Continue the Ivory Hall school platform. Read PROJECT_STATE.md
   and pick up at the next unbuilt feature." Paste this file if it can't read it directly.
4. We build **one feature at a time**, commit it, update this file, then move on —
   never a giant multi-feature dump.

## How to get this code out of this chat environment

Ask Claude (in this chat) to zip `/home/claude/school-platform` (excluding
node_modules) and present it via `present_files` — you'll get a download link.
Unzip locally, `git log` will show real commit history, then:
```
git remote add origin <your-empty-github-repo-url>
git push -u origin main
```

## Stack (confirmed, do not change without discussion)

- **Backend:** Node.js, Express, MongoDB + Mongoose, JWT auth (access token
  in memory on client / refresh token in httpOnly cookie), bcryptjs, zod validation, helmet, cors, express-rate-limit.
- **Frontend:** React 19 + Vite, React Router v6, Tailwind CSS 3, axios,
  lucide-react icons. TanStack Query / React Hook Form / Recharts NOT yet
  added — will be pulled in when a feature actually needs them (e.g. React
  Hook Form when we build the longer Admissions application form).
- **Design tokens:** navy (#0a1220–#eef1f5 scale), ivory (#fdfcfa/#faf7f1),
  champagne accent (#b8965a, used sparingly), Fraunces (display) + Inter (body).
  Defined in `client/tailwind.config.js`.

## What's built (Feature 1: Authentication) ✅

**Backend** (`server/`)
- `models/User.js` — core identity for all roles (password hashed via bcrypt pre-save hook)
- `utils/roles.js` — single source of truth for the 13 roles
- `utils/tokens.js` — JWT sign/verify, refresh token hashing (sha256, never store raw)
- `middleware/auth.js` — `protect` (verifies access token, loads req.user) + `authorize(...roles)`
- `middleware/validate.js` — generic zod-schema middleware, reused by every future module
- `middleware/errorHandler.js` — centralized error shape, handles Mongoose/JWT error types
- `controllers/authController.js` + `routes/authRoutes.js` — register (parent-only
  self-signup), login, refresh (rotates token), logout, me, change-password
- Rate limiting on login/register (20 req/15min)
- `app.js` / `server.js` — helmet, cors (credentials), cookie-parser, health check at `/api/health`
- Verified: `npm install` succeeds, all files pass `node --check` syntax validation.
- **NOT yet verified: a live request against a real MongoDB** — do this first when you
  run it locally (see "Your first local run" below). This is the most important
  thing to test before we build on top of it.

**Frontend** (`client/`)
- `api/axios.js` — access token kept in memory only (XSS-safe), auto-refreshes
  on 401 via httpOnly cookie, dedupes concurrent refresh calls
- `api/authApi.js`, `context/AuthContext.jsx` — silent session resume on page load
- `routes/ProtectedRoute.jsx` — handles booting/unauthenticated/wrong-role states
- `utils/navConfig.js` — role → sidebar nav map (per spec §44), extend this when
  adding each new module's route
- `components/ui/` — Button, TextField, Alert (reusable across all future forms)
- `components/layout/` — Sidebar, Topbar (user menu, logout)
- `layouts/AuthLayout.jsx`, `layouts/DashboardLayout.jsx`
- `pages/auth/LoginPage.jsx`, `RegisterPage.jsx` — real forms, wired to backend
- `pages/dashboard/DashboardHome.jsx` — shows only real account data, **deliberately
  has no fake stat cards** (per project rule: never hardcode metrics)
- Verified: `npm run build` succeeds with no errors.

## What's built (Feature 2: School Settings + Admin-created Staff/Students) ✅

**Backend** (`server/`)
- `models/SchoolSettings.js` — singleton (via `.getSettings()` static, never
  instantiate directly), academic years with nested terms, configurable
  `gradingBands` array (grading logic is NOT hardcoded anywhere — every future
  results/report-card feature must read bands from here)
- `models/Counter.js` — atomic sequence generator (`getNextSequence("student")`
  etc.) — concurrency-safe, unlike counting existing docs
- `models/Staff.js`, `models/Student.js` — profiles referencing `User`;
  Student has a `guardians[]` array of `{parent, relationship, isPrimary}`
- `controllers/staffController.js` — create (User+Staff in one Mongo
  transaction), list (paginated+searchable), get, update, deactivate (soft:
  revokes login, doesn't delete records)
- `controllers/studentController.js` — create is the most complex operation
  so far: creates the student's own login, finds-or-creates each guardian's
  login by email, creates the Student profile — all one transaction. Also:
  list, get (with ownership check — a parent/student can only fetch their
  own record, enforced server-side not just hidden in UI), `/me/children`
  for the parent dashboard, update, withdraw.
- `utils/userProvisioning.js` — `generateTempPassword()`, documented as a
  stopgap (see "Known simplifications" below)
- `utils/pagination.js` — shared `?page=&limit=&search=` handling, reused by
  every list endpoint from here on
- Routes mounted: `/api/settings`, `/api/staff`, `/api/students`

**Frontend** (`client/`)
- New reusable components: `DataTable` (loading/empty states built in),
  `Modal`, `SelectField`, `StatusBadge`
- `pages/dashboard/StaffPage.jsx` — searchable list + create modal; after
  creation, shows the generated temp password once in a copy-to-clipboard
  panel (this UI will be deleted once real email invites exist)
- `pages/dashboard/StudentsPage.jsx` — same pattern, plus a guardian
  sub-form; explains inline that an existing guardian email gets linked,
  not duplicated
- `pages/dashboard/SettingsPage.jsx` — school info form + academic year
  create/activate (term creation exists on the backend, not yet in this UI)
- Routes added with per-page `allowedRoles` (e.g. Settings is
  admin/super-admin only, Staff also allows HR manager, Students also
  allows admissions officer/teacher/principal/VP)
- Verified: `npm run build` succeeds, zero errors.

**⚠️ Still needs a live DB test** (same caveat as Feature 1): register an
admin-role user directly in MongoDB (or temporarily allow `role` in the
register payload) to get your first admin login, then test: Settings →
add academic year → Staff → add staff → Students → enroll student
(check the guardian dedup by reusing an email). Mongoose transactions
**require a replica set** — MongoDB Atlas works out of the box, a bare
local `mongod` standalone does not. Use Atlas, or run `mongod` with
`--replSet rs0` and initiate it, if you want to test locally without Atlas.

**✅ Live-tested successfully** (2026-08-13): register → manual promote-to-admin
via Atlas → login as admin → Settings/Staff/Students all confirmed working
against a real MongoDB Atlas cluster.

## Patch on top of Feature 2 (from live-testing feedback)

- **Field-level validation errors.** Was: one generic "Validation failed"
  banner. Now: the specific field is highlighted with its specific message
  (`client/src/utils/parseFieldErrors.js`). The student form maps nested
  API paths (`guardians.0.email`) back to the flat form field
  (`guardianEmail`) — see `GUARDIAN_FIELD_MAP` in `StudentsPage.jsx`.
- **Guardian relationship clarified** — was always free text (not
  parent-only), just wasn't obvious; relabeled "Relationship to student"
  with example placeholders.
- **Student email is now optional at enrollment.** If left blank, backend
  generates one from name + studentId + a configurable domain
  (`SchoolSettings.studentEmailDomain`, editable on the Settings page —
  `server/utils/generateStudentEmail.js`). Rationale: many secondary
  students don't have a personal email yet; admin can still type a real
  one if they have it.
- Clarified (no code change) that "email already exists as admin, cannot
  also be a parent" is correct behavior — one email can't be two different
  role-logins at once. To test guardian dedup properly, use a second
  **parent**-role test account's email, not an admin's.

## What's built (Feature 3: Classes/Subjects — core academics) ✅

**Backend** (`server/`)
- `models/Subject.js` — simple: name, code (unique), department
- `models/Class.js` — the central academic grouping. Belongs to an academic
  year via `academicYearId` (references the `_id` of a subdocument inside
  `SchoolSettings.academicYears` — can't `.populate()` a subdocument across
  collections, so `academicYearLabel` is stored as a denormalized snapshot
  at creation time). `subjects[]` pairs each Subject with the teacher
  teaching it *for that class* (same subject can have different teachers
  in different classes).
- `controllers/classController.js` — full class lifecycle: create/list/get/
  update, `PATCH /:id/teacher` (assign class/form teacher), `POST /:id/subjects`
  + `DELETE /:id/subjects/:subjectId` (subject-teacher pairing), roster via
  `GET/POST/DELETE /:id/students` (add enforces capacity if set, and keeps
  `Student.class` + `Student.yearGroup` in sync automatically)
- `?mine=true` on `GET /api/classes` — resolves the logged-in teacher's
  Staff record server-side and filters to classes where they're the class
  teacher OR a subject teacher; powers the teacher "My Classes" page
  without the frontend needing to know the teacher's own Staff `_id`

**Frontend** (`client/`)
- `components/ui/Tabs.jsx` — reusable
- `pages/dashboard/AcademicsPage.jsx` (admin/principal/VP) — tabbed
  Classes + Subjects
- `components/dashboard/ClassDetailModal.jsx` — the workhorse: assign
  class teacher, add/remove subject-teacher pairs, search-and-add students
  to the roster (search results are filtered client-side to students with
  no `class` set, so you can't accidentally double-assign someone),
  remove students
- `pages/dashboard/MyClassesPage.jsx` (teacher/form tutor) — same
  `ClassesPanel` component reused in read-mostly mode (`canManage={false}`,
  `mineOnly`)
- Build verified clean.
- **✅ Live-tested successfully** (per your confirmation): Subjects, Classes,
  teacher/subject assignment, and roster management all working against
  real data.

## Patch on top of Feature 3 (from live-testing feedback)

Caught during your testing: teachers could see the **entire school's**
student list via `GET /api/students`, not just their own classes' students —
a real least-privilege gap, not just a display preference.

- `listStudents`: when `req.user.role === 'teacher'`, resolves their Staff
  record, finds classes where they're class teacher or a subject teacher,
  filters students to `class: { $in: classIds }`. No Staff record/no
  classes → empty list, not an error.
- `getStudent` (single record): same ownership check — a teacher can't view
  a specific student outside their classes by ID either.
- Renamed teacher's nav/page to "My Students" with copy reflecting the scope.
- "Enroll student" button now hidden for roles that aren't authorized to
  create (was visible to teachers before, would 403 on click).

**✅ Live-tested successfully** (confirmed early in testing) — "My Students"
correctly scoped to the teacher's own classes only.

## What's built (Feature 4: Attendance) ✅

**Backend** (`server/`)
- `utils/studentAccess.js` — **new shared module**, extracted from the
  teacher-scoping patch on Feature 3. `assertCanViewStudent(user, student)`
  is now the one place that decides who can see a given student's data:
  leadership roles (super_admin/admin/principal/VP/admissions officer) see
  anyone; teacher/form_tutor only their own classes; parent only their
  children; student only themselves. `studentController.getStudent` was
  refactored to use this instead of its own copy — **any future per-student
  module (Assignments, Results, Finance) should call this too, not
  reimplement the check.**
- `models/Attendance.js` — one record per student per day (unique index on
  `student+date`); `markedBy` references `User` not `Staff` (an admin
  without a Staff profile can still mark attendance)
- `controllers/attendanceController.js`:
  - `markAttendance` — bulk upsert for a whole class+date via `bulkWrite`,
    validates every submitted student is actually in that class
  - `getAttendanceSheet` — roster merged with existing marks, for the
    marking UI
  - `getStudentAttendance` / `getMyAttendance` — history + computed summary
    (`rate = (present+late)/total × 100`, **documented assumption** — late
    counts toward the rate, only absent/excused don't; revisit if the
    school wants it differently)
  - `getClassAttendanceSummary` — per-student totals for a class, ready for
    a future class-level attendance report
  - Every marking/viewing endpoint re-checks "do you actually teach this
    class" server-side, not just via the outer role gate

**Frontend** (`client/`)
- `MarkAttendancePanel` — class + date pickers, roster with 4-state status
  pills (Present/Late/Absent/Excused) per student, optional remarks,
  "mark all present" shortcut, blocks save until everyone's marked
- `MyAttendanceView` (student) / `ChildrenAttendanceView` (parent, tabbed
  across children if more than one) — share `SummaryCards`/`RecordsTable`
  to avoid duplicating the layout
- `AttendancePage` — single route (`/dashboard/attendance`) that renders
  the right view per role; nav already pointed here from Feature 1
- `StatusBadge` extended with attendance colors (reused component, not a new one)
- Build verified clean. **✅ Live-tested successfully** (per your confirmation) — marking, persistence on reload, parent view, student view, and cross-teacher isolation all confirmed against real data.

## Patch on top of Feature 4 (from live-testing feedback)

Caught during your testing: a teacher who is the **class teacher for Class A**
but only teaches **one subject in Class B** (someone else's class) could see
and mark Class B's full daily register too. Since attendance is a
whole-class daily register (one mark per student per day, not per subject
period), that access should belong to Class B's class teacher alone.

- `utils/studentAccess.js` — added `isClassTeacherOf()` (strict class-teacher
  match), kept separate from `isTeacherOfClass()` (class teacher OR subject
  teacher, still used for My Classes and per-student history lookups —
  those are legitimately broader use cases)
- Attendance marking/viewing/class-summary endpoints now gate on
  `isClassTeacherOf`, not the broader check
- `GET /api/classes?mine=classTeacher` — narrower variant of `mine=true`,
  used specifically by the Attendance class picker
- A teacher who only teaches subjects (no class-teacher assignment) now
  sees a clear explanation in the Attendance picker instead of a bare
  "no classes" message

**✅ Live-tested successfully** (per your confirmation) — the class-teacher
scoping and the My Students clarification (kept intentionally broad — class
teacher OR subject teacher — this is a documented, deliberate difference
from Attendance's narrower scope) both confirmed working as intended.

## What's built (Feature 4b: Subject-level attendance + discrepancy detection) ✅

Answers a real gap you caught: the daily register only shows "came to
school," not "sat through every class." This adds per-subject attendance
without needing a full Timetable module (deferred — see below).

**Backend** (`server/`)
- `models/SubjectAttendance.js` — one record per student per **subject**
  per day (separate collection from `Attendance`, the daily register)
- `utils/studentAccess.js` — added `isSubjectTeacherOf()`: a teacher can
  only mark/view the specific subject(s) they're assigned within a class,
  not a colleague's subject in the same class
- `controllers/subjectAttendanceController.js` — same bulk-upsert +
  roster-merge pattern as the daily register, scoped per subject. The
  important one: `getStudentSubjectAttendance` cross-references daily +
  subject records per date and returns `discrepancies` — any day the
  student was present/late at the daily register but marked absent from a
  subject. **That's the actual "skipped a class" signal.**
- Routes nested under `/api/attendance/subject/*` (mark, sheet, `/me`, `/student/:id`)

**Frontend** (`client/`)
- `SubjectAttendancePanel` — class + subject picker (subject list narrowed
  to what the logged-in teacher actually teaches unless they're
  leadership), same status-pill roster UI as the daily panel
- `AttendancePage` — marker roles now get tabs: **Daily Register** / **By Subject**
- `SubjectBreakdown` (shared component) — per-subject attendance rate
  table + amber alert banners naming exactly which subject(s) were missed
  on which date. Rendered under both `MyAttendanceView` (student) and
  `ChildrenAttendanceView` (parent, per selected child)
- Build verified clean. **✅ Live-tested successfully** (per your
  confirmation) — subject marking, discrepancy detection, and the "My
  Students" scope question were all confirmed working as intended.

**✅ All confirmed working** (per your testing): daily-vs-subject
discrepancy detection, cross-teacher isolation, and the class-teacher-only
scoping all verified against real data.

## Known simplification: no Timetable yet

This is subject-level, not period-level — it tells you "did they attend
Mathematics today," not "did they attend Mathematics, 3rd period, 10:15am."
A student could technically be marked absent for a subject that only meets
once a week, and that's fine, but there's no time-of-day precision. Proper
period-by-period tracking needs the Timetable module (spec §16), which
isn't built. When it is, this data model extends naturally — Subject
attendance is already keyed by class+subject+date, a period/time field
could be added without breaking anything built so far.

## What's built (Feature 5: Assignments/Homework) ✅

**Scope decision, made explicitly rather than faking it:** no file storage
service exists yet (Cloudinary/S3 — still "planned," not implemented).
Rather than a file-upload button that silently does nothing, assignments
use text instructions + an optional resource link, and students submit
text and/or a link. Swap this for real uploads once the storage module exists.

**Backend** (`server/`)
- `models/Assignment.js` — class + subject + teacher (must be the actual
  subject teacher for that class/subject, enforced at creation via
  `isSubjectTeacherOf`, same helper Attendance uses)
- `models/Submission.js` — one per student per assignment (unique index);
  `isLate` computed from `dueDate` at submit time; resubmission allowed
  until graded, then locked
- `assignmentController.listAssignments` — the one place all role-scoping
  lives: student → own class; parent → requires `?studentId=` (ownership
  checked via `assertCanViewStudent`); teacher → their own assignments;
  leadership → everything, filterable. Student/parent responses get
  `mySubmission` status inlined so the list doesn't need N follow-up calls.
- `submissionController` — submit/resubmit, `listSubmissions` (roster
  merged with status, same pattern as the Attendance sheet), `gradeSubmission`
  (score capped at `maxScore`, locks the student's edit ability once graded)
- `assertCanManageAssignment` exported from `assignmentController` and
  reused by `submissionController` — one ownership check, not two copies

**Frontend** (`client/`)
- `TeacherAssignmentsView` + create modal (class/subject narrowed to what
  the teacher actually teaches — same pattern as `SubjectAttendancePanel`)
- `SubmissionsReviewModal` — roster with status badges, inline
  expand-to-grade (score + feedback) per student
- `StudentAssignmentsView` + submit modal — instructions/resource link,
  submit text/link, resubmit until graded, read-only once graded
- `ParentAssignmentsView` — tabbed across children, read-only status + score
- Build verified clean. **✅ Live-tested successfully** (per your
  confirmation) — full create → submit → grade → view-as-student →
  view-as-parent → cross-teacher-isolation flow all confirmed working.

## Your next local test (do this before Feature 6)

1. As a teacher: Assignments → New assignment → pick a class/subject you
   teach → fill it in → due date **today or tomorrow** → save.
2. As a student in that class: Assignments → open it → submit text and/or
   a link.
3. Back as the teacher: click into the assignment → confirm the student
   shows "submitted" → expand → grade it (score + feedback) → save.
4. As the student again: confirm the assignment now shows the score, and
   that resubmitting is no longer possible (form should say it's graded, read-only).
5. As the parent of that student: confirm Assignments shows the same
   status/score, read-only.
6. As a teacher who does NOT teach that subject/class: confirm they don't
   see this assignment in their list, and can't reach its submissions via
   a direct API call either (403, not data).

## What's built (Feature 6: Admissions application workflow) ✅

**Scope decisions, made explicitly rather than faked:**
- No payment gateway integrated yet (Stripe/Paystack still "planned," per
  README). The application fee is real data, but admissions staff mark it
  paid/waived manually — like confirming an offline bank transfer — rather
  than a checkout button that doesn't actually charge anyone.
- No file storage yet — documents are a checklist staff tick off as
  received (same honesty-scoped pattern as Assignments' resource links).

**Backend** (`server/`)
- `models/Application.js` — full applicant/student/previous-school/medical
  detail, an embedded documents checklist, fee tracking, and an embedded
  `timeline[]` — every status change is logged (who, when, note) directly
  on the record, satisfying the spec's "application timeline" requirement
  without a separate audit system.
- 11-status pipeline per spec §11: draft → submitted → under_review →
  documents_required → interview_scheduled → assessment_scheduled →
  accepted/waitlisted/rejected → withdrawn/enrolled.
- **One explicit endpoint per action** (submit, withdraw, review, documents,
  fee, interview, assessment, decision, offer-response) instead of one
  generic PATCH guessing intent from arbitrary fields — each action gets
  its own validator and its own correct permission check.
- `utils/enrollApplicant.js` — accepting an offer creates a **real** Student
  record in a transaction, reusing `generateStudentEmail`/`getNextSequence`
  from Feature 2. The applicant parent already has a real account from
  applying, so this links them as guardian rather than find-or-create.
  This is the actual admissions→enrollment connection the spec asks for.
- `getAdmissionsSummary` — real aggregation counts for the dashboard, no
  hardcoded numbers.
- `SchoolSettings.admissionsApplicationFee` — configurable, defaults to 0.

**Frontend** (`client/`)
- `ApplicationFormModal` — create + edit-while-draft (locked once submitted)
- `ApplicationDetailModal` — the workhorse: full record, editable documents
  checklist, fee status control, interview/assessment scheduling, decision
  recording, and parent offer accept/decline (accepting shows a one-time
  credentials panel for the new student login — same pattern as
  Staff/Students enrollment). All gated by role inside **one shared
  component**, not three near-duplicates.
- `MyApplicationsView` (parent) / `AdmissionsDashboard` (staff — real
  summary cards + status/search filters)
- Settings page gained the application fee field
- Parent nav gained "Admissions" (an existing parent can apply for another child)
- Build verified clean. **⚠️ Partially live-tested** — you caught a real
  bug on the first pass (see patch below). Retest needed before Feature 7.

## Patch on top of Feature 6 (from live-testing feedback)

Two real bugs, both from your first testing pass:

1. **Reopening a saved draft application hung forever.** `getApplication`
   populates `applicant` before the ownership check runs, so
   `application.applicant.toString()` no longer equals the parent's id
   (it's a populated document, not a raw ObjectId) — the real owner got
   403'd. Fixed to check both shapes (`applicant._id` if populated,
   `applicant` if not). Also: the frontend had no error handling on that
   fetch, so a failed request just spun forever instead of showing an
   error — fixed too, now shows the actual error message.
2. **`VersionError` on `/api/auth/refresh` under concurrent requests**
   (visible in your server log from React dev-mode's double-effect-firing,
   but a real risk in production too — e.g. two browser tabs refreshing
   near-simultaneously). The old code did a read-modify-save on the whole
   User document to append a refresh token; two concurrent requests race on
   that save and the second one throws. Fixed by switching to atomic
   MongoDB update operators (`$push`/`$slice` to append+cap, `$pull` to
   remove) throughout `authController.js` instead of read-modify-save —
   eliminates the race entirely rather than just making it less likely.

**✅ Retested and confirmed working** (per your feedback) — you then
identified three real workflow gaps, addressed in the patch below.

## Patch on top of Feature 6: real readiness gating + two-sided documents + staff schedule

You raised three legitimate "this isn't how a real school works yet" points:

1. **A decision could be recorded with no actual checks** — staff could
   accept an application regardless of whether documents were verified,
   the interview happened, or the entrance assessment was passed.
   `recordDecision` now blocks `accepted` by default unless: all documents
   are staff-verified, the interview (if one was scheduled) is marked
   completed, the assessment (if one was scheduled) is marked completed,
   and the score meets the pass mark (if both are recorded). An explicit
   `override` flag bypasses this for legitimate exceptions — the frontend
   surfaces it as an "Override and accept anyway" button only after a
   block, not as a default option.
2. **Documents were staff-only, no parent action** — split into
   `submittedByParent` (the applicant's real, actionable "I've provided
   this") and `verifiedByStaff` (the school's confirmation — the actual
   source of truth the decision gate checks). Two endpoints, merged by
   document name so neither side's edits overwrite the other's.
3. **No admin record of scheduled meetings** — new "Interview & assessment
   schedule" tab on the Admissions dashboard, aggregating every upcoming
   (not-yet-completed) interview and assessment across all applications in
   one sorted list, with applicant contact info.

**✅ Confirmed working** (per your testing) — decision gating, two-sided
documents, and the staff schedule tab all working as intended. This
directly led to your follow-up: real file upload instead of a checkbox
(see the patch below).

## Patch: real document upload/download + a working Documents page

Two more things you flagged:

1. **Documents were self-report only, no actual file.** Now real — parents
   upload an actual file (PDF/JPG/PNG/DOC/DOCX, 10MB max) via `multer` to
   local disk storage on the server. Uploading auto-marks it "provided"
   and **resets staff verification** (a replaced file genuinely needs
   re-checking). Files are never served from a public route — only through
   an authenticated download endpoint (owner or staff), since these can be
   sensitive documents (birth certificates, medical info).
   - **Known simplification, flagged honestly:** local disk storage does
     NOT survive redeploys on ephemeral-filesystem hosts (Render, Heroku,
     etc. wipe the filesystem on every deploy). Fine for local dev and
     hosts with persistent disks; move to S3/Cloudinary before a real
     production deploy. The interface is written so that swap only touches
     `server/middleware/upload.js` and two controller functions — not the
     routes, validators, or any frontend code.
2. **The "Documents" sidebar item was a dead link.** Now real — shows
   every document a parent has uploaded across all their applications,
   with working downloads.

**✅ Confirmed working** (per your testing).

## Patch: staff can also upload on an applicant's behalf

Real front-office gap: documents don't only arrive through the parent
portal (hand-delivered, emailed, scanned in). Staff can now upload for any
application via the same pipeline. Since staff uploading directly means
they've seen the document themselves, that upload **auto-verifies**
immediately — unlike a parent's upload, which always needs a separate
staff verification step afterward.

**Additional test step:** as staff, open an application and use "Upload
for applicant" on a document that has no file yet — confirm it uploads
AND is immediately marked verified (no separate verification step needed
for staff-sourced uploads).

## Earlier test checklist (document upload/download — confirmed working)

1. Parent uploads a real file for a document → shows filename/upload date.
2. Staff downloads it, verifies it.
3. Parent re-uploads a different file → staff verification resets to unchecked.
4. Downloading someone else's document is rejected.
5. Parent's Documents page shows uploaded files with working downloads.
6. Disallowed file types (`.zip` etc.) are rejected with a clear error.
7. Files over 10MB show "File is too large (max 10MB)."

**✅ All confirmed working.**

## What's built (Feature 7: Assessments & Results) ✅

Builds directly on Class/Subject (Feature 3), the subject-teacher/
class-teacher ownership patterns from Attendance and Assignments, and the
configurable grading bands from Feature 2 that had sat unused until now.

**Backend** (`server/`)
- `utils/attendanceSummary.js` — refactored out of duplicated code in
  `attendanceController`/`subjectAttendanceController`; now also used by
  report cards. Three consumers, one calculation.
- `utils/grading.js` — `getGradeForPercentage()` is the ONLY place a grade
  letter gets computed, always against `SchoolSettings.gradingBands`.
- `models/Assessment.js` / `models/Result.js` — exam/test/coursework/quiz
  definitions scoped to class+subject+term, with a `weight` field for
  term-average calculation; one score per student per assessment.
- `resultController.getResultsSheet` — roster + scores + **live class
  rank** (standard competition ranking, ties share a rank).
- `models/ReportCard.js` — deliberately lightweight: only comments/
  conduct/publish state are stored. Subject grades and attendance are
  **computed live** from Results/Attendance every time a report card is
  requested, never cached — they can't drift from the source data.
- `reportCardController.getReportCard` — aggregates every assessment in
  the student's class for a term, computes each subject's
  weight-normalized average (only counting assessments with an entered
  result), an overall average, and an attendance summary using the term's
  actual start/end dates from Settings. **Access gated like the daily
  attendance register**: full/preview access is leadership or the
  class teacher only, not every subject teacher — parents/students only
  ever see it once published.

**Frontend** (`client/`)
- `TeacherAssessmentsView` + `ResultsEntryModal` (score/comment entry with
  live rank column)
- `StudentResultsView` / `ParentResultsView` (tabbed across children) with
  a "View report card" button
- `ReportCardModal` — year/term pickers, subject table, overall row,
  attendance cards, editable comments + publish toggle for the class
  teacher/leadership, read-only + "not yet published" message otherwise
- **Nav bug fixed**: the teacher role has been missing a Results sidebar
  entry entirely since Feature 1 — nobody caught it until this feature
  needed it. Added.
- Build verified clean. **Not yet live-tested.**

## Patch: missing "Add term" UI

You hit a real dead end testing Feature 7: the backend for adding a term
has existed since Feature 2, but there was never a form for it in Settings
— flagged as deferred at the time, forgotten until Assessments actually
needed a term to exist. Fixed: each academic year in Settings now lists
its terms and has an "Add term" button. No backend changes needed.

## Patch: report card "placeholder" bug + missing staff entry point

Two real gaps caught testing Feature 7 (you correctly identified steps
6-9 couldn't be confirmed):

1. **Report card showed a placeholder with no data.** `ReportCardModal`
   defaulted its year/term to whichever year is marked globally "current"
   in Settings, not the year the student's actual class belongs to — those
   can diverge, and when they do, the report card queries a term with zero
   matching assessments. Fixed: now resolves the student's class first,
   defaults to THAT class's year/term.
2. **No staff UI to open a report card at all.** It only existed on the
   student's own page and the parent's page — nothing on the teacher/admin
   side ever called it. Not a testing gap, a genuinely missing feature.
   New: Results page (staff view) now has an "Assessments" / "Report
   Cards" tab — the Report Cards tab is class-teacher-scoped (same
   ownership rule as the daily attendance register — a subject teacher who
   isn't the class teacher has nothing to manage there, by design) with a
   roster and "View report card" button per student.

**⚠️ Not yet retested** — please redo steps 5-9 of the checklist below,
they were the ones blocked by these two gaps.

## Patch: missing grading bands UI + confirmed design decisions

Same pattern as the "Add term" gap: grading bands (the A/B/C/D/F scale,
configurable per school) have been fully wired on the backend since
Feature 2 — but there was never a Settings page section to view or edit
them, so there was genuinely nowhere to "cross-check" a grade against.
Fixed: Settings now has a "Grading system" section, an editable table
(grade/min%/max%/remark) with add/remove rows.

Also confirmed, no code changes needed — these already worked as intended:
- **Assignments (homework) and Assessments (exams/tests) stay separate by
  design.** A teacher can manually create a "coursework" assessment and
  enter a derived score if they want assignment work to count toward the
  report card — no automatic linking, per your explicit preference.
- **Only the class teacher or admin can publish a report card** — a
  subject teacher gets no publish button and would be rejected server-side too.
- **A subject teacher can only enter results for assessments they created**
  in their own subject — already enforced.
- **Report card "collation" is automatic**, not manual — it live-computes
  the cross-subject average the moment it's opened; the class teacher's
  actual job is just reviewing it, adding comments, and publishing.

## Your next local test (do this before Feature 8)

1. **Settings** → confirm your academic year has at least one term with
   real start/end dates (needed for the attendance section of report cards).
2. **As a teacher**: Results → New assessment → pick a class/subject you
   teach → pick the term → save. Click into it → enter scores for a few
   students (leave one blank) → Save results → confirm the **rank** column
   updates correctly (highest score = rank 1, ties share a rank).
3. **As the same or another teacher**, create a second assessment in the
   same subject/term with a different weight, enter scores.
4. **As a student** in that class: Results → confirm both assessments show
   with correct %/grade (cross-check the grade against your configured
   grading bands in Settings).
5. Click **View report card** → pick the right year/term → as a
   non-class-teacher this should say "not yet published." Confirm.
6. **As the class teacher** (or admin) for that class: open the same
   student's report card → confirm you see the full breakdown (this is the
   staff preview, works before publishing) → the subject average should
   match a weighted calculation of the two assessments, not a simple mean.
7. Add a **conduct** note and a comment, save, then **Publish**.
8. **Back as the student/parent**: confirm the report card is now visible
   with the comments and correct attendance numbers for that term's date range.
9. As a teacher who does NOT teach that subject/class, confirm they can't
   reach the results-entry screen or a full report-card preview for that student.

## Earlier test checklist (readiness gating + two-sided documents patch)

This is a long one — the whole point was testing the full pipeline end to end,
including the new gating. Superseded by file upload above, but still valid
for the gating logic itself:

1. **As a parent**: Admissions → New application → fill in a child's
   details → Save as draft → reopen → **Edit** works → **Submit application**.
2. **As admissions officer/admin**: Admissions dashboard → **Start review**
   on it.
3. Open the application: in the **Documents** section, toggle a couple of
   items in the **Verified** column (staff side) → Save. Leave at least one
   unverified.
4. **Try to accept it anyway**: Decision → Accept → Record decision. You
   should see it **blocked** with a readiness checklist showing what's
   missing (documents not fully verified), and an "Override and accept
   anyway" option appears rather than the decision just failing silently.
5. Go back and verify the remaining document(s), **schedule an interview**
   (future date/time), then in the same form check **"The interview has
   taken place"** and save.
6. **Schedule an assessment** with a pass mark and a score that's *below*
   the pass mark, mark it completed. Try **Accept** again — should still
   be blocked, this time citing the assessment result.
7. Change the score to *above* the pass mark, save, try **Accept** again —
   should now succeed with no block.
8. **As the parent**: open the application, go to Documents, toggle
   something in the **Provided** column (parent side) — confirm it saves
   independently of the staff column (staff's verified checkmarks shouldn't move).
9. Check **Admissions → Interview & assessment schedule** tab (staff) —
   confirm the interview/assessment you scheduled appear there before being
   marked complete, and disappear from the "upcoming" list once completed.
10. **Back as the parent**: accept the offer, confirm real enrollment (new
    Student record, one-time credentials, application status → enrolled).
11. As a sanity check on the override: try accepting a *different*, clearly
    unready application, hit the block, and confirm "Override and accept
    anyway" actually works and records the override in the timeline note.

## What's built (Feature 8: Finance — fee structures, invoices, payments) ✅

Same honesty-scoped decision as Admissions' application fee: no payment
gateway is integrated (Stripe/Paystack still "planned"). Finance staff
record payments manually — like confirming a bank transfer — rather than
a checkout button that doesn't actually charge anyone.

**Backend** (`server/`)
- `models/FeeStructure.js` — reusable fee template per year group + term
  (e.g. "Year 9 Day — Term 1"), itemized (tuition/boarding/transport/etc.)
- `models/Invoice.js` — a student's actual bill. **Items are snapshotted**
  at creation from whichever fee structure was used — editing that
  structure later never retroactively changes an invoice already issued.
- `models/Payment.js` — manually-recorded payments with auto-generated
  receipt numbers (`RCT-0001`)
- `utils/financeHelpers.js` — `computeInvoiceStatus()` is the only place
  invoice status gets decided (unpaid/partially_paid/paid/overdue/
  cancelled); computed live in API responses so "became overdue purely
  because time passed" doesn't need a background cron job
- `invoiceController`: single invoice creation (manual items or from a fee
  structure), **bulk generation** across a year group (skips students who
  already have an invoice from that exact fee structure — safe to
  re-click), role-scoped listing (finance staff: everything; parent:
  own children only via `?studentId=`), payment recording (hard-capped at
  the outstanding balance), cancellation (blocked once anything's been paid)
- `financeSummaryController`: real aggregated dashboard numbers — total
  revenue, revenue this term, outstanding fees, invoice status counts, a
  **live** overdue count (not the possibly-stale stored status). Nothing hardcoded.

**Frontend** (`client/`)
- `FeeStructuresPanel` — create form (year/term/year-group/boarding scope
  + itemized lines) + list
- `CreateInvoiceModal` (single) / `BulkGenerateModal` (year-group-wide,
  pre-selects matching students, reports skipped duplicates)
- `InvoiceDetailModal` — items/discount/total/paid/balance, payment
  history, record-payment form, cancel — shared by staff (full actions)
  and parents (read-only)
- `ReceiptModal` — printable via browser print (no PDF library — same
  scope pattern as everywhere else "no infra for X yet" applies)
- `FinanceDashboard` (staff, real summary cards + Invoices/Fee Structures
  tabs) / `ParentFeesView` (tabbed across children)
- Routes at both `/dashboard/finance` (staff nav) and `/dashboard/fees`
  (parent nav — pre-existing nav config used different paths per role)
- Build verified clean. **Not yet live-tested.**

## Your next local test (do this before Feature 9)

1. **As admin/accountant**: Settings → confirm you have an academic
   year+term with real dates. Finance → Fee Structures → create one for a
   year group you have real students in (e.g. "Year 9 Day — Term 1") with
   2-3 items.
2. Finance → Invoices → **Bulk generate** → pick that fee structure → set
   a due date → confirm it lists the matching students, pre-selected →
   generate → confirm the right number of invoices were created.
3. Click into one invoice → confirm items/total match what you configured.
4. **Record a partial payment** (less than the total) → confirm status
   becomes "Partially paid" and the balance is correct.
5. Record a second payment covering the rest → confirm status flips to "Paid".
6. Try to **cancel** a different, unpaid invoice → should succeed. Try to
   cancel one with a payment on it → should be rejected.
7. Click **View receipt** on a payment → confirm it shows correct details
   and the Print button works.
8. **As the parent** of that student: Fees → confirm the same invoice
   shows with the correct status, and you can view (but not record
   payments on) it.
9. Try recording a payment as a parent directly via the API — should be rejected.
10. Set an invoice's due date in the past (or wait), reload the list —
    confirm it now shows "Overdue" even though nothing was written to the
    database to make that happen (this is the live-computed status working).
11. Check the Finance dashboard summary cards reflect real numbers matching
    what you just did (revenue, outstanding, overdue count).

## What's explicitly NOT built yet

1. **Public marketing website** — can be built in parallel any time.
2. **Timetable** (time slots/periods) — deferred; see "Known simplification" above.
3. **Cloud file storage** (Cloudinary/S3) — Admissions documents use REAL
   local-disk upload/download, but should move to cloud storage before a
   production deploy (local disk doesn't survive redeploys on ephemeral
   hosts). Assignments still uses text/links, not uploads — same
   underlying gap, not yet addressed there.
4. **Payment gateway** (Stripe/Paystack) — Finance now has real invoicing
   and payment tracking (Feature 8), but payments are recorded manually by
   staff, not collected online. This is the natural next upgrade to
   Finance specifically, whenever it's prioritized.
5. **General Document Management** (spec §34 — staff docs, school
   policies, forms, certificates, secure access control) — the parent
   Documents page currently only shows admissions documents; the
   school-wide version is a separate, larger, not-yet-built module.
6. **Timetable-based (period-level) results/attendance** — Assessments and
   Attendance are both term/subject-scoped, not tied to actual class
   periods, since Timetable isn't built (see item 2).
7. Communications, Notifications, Events, Calendar.
8. Library, Transport, Boarding, Inventory, HR/Leave.
9. Reporting/Analytics (school-wide dashboards on top of the per-class/
   per-student data that now exists for attendance, results, and finance),
   Audit logs, security hardening.
10. A proper first-admin bootstrap script (currently manual — see below).
11. Automatic parent notification on absence/discrepancy/new assignment/
    new results/admissions status change/invoice due (spec calls for this;
    needs the Notifications module first).

## Demo/seed accounts

None yet — no seed script exists.

## Your first local run (do this before we add Feature 2)

```
# 1. Get a MongoDB connection string (MongoDB Atlas free tier is easiest)
# 2. Backend
cd server
cp .env.example .env      # paste your MONGO_URI, set real JWT secrets
npm install
npm run dev                # should print "[db] connected" and "[server] listening..."

# 3. In a second terminal
cd client
cp .env.example .env
npm install
npm run dev                 # http://localhost:5173

# 4. In the browser: go to /register, create a parent account, confirm you land on /dashboard
#    Refresh the page — you should stay logged in (tests the refresh-token flow)
#    Log out, log back in via /login
```

If anything fails here, tell Claude the exact error before we build Feature 2 —
auth is the foundation everything else sits on.

## Known simplifications to revisit later

- No email verification flow yet (field exists on User model, unused).
- No forgot-password flow yet (fields exist on User model, unused).
- **No way to create the first admin account through the UI yet** — register
  is parent-only, and staff creation requires being logged in as an admin
  already (chicken-and-egg). For now, create your first admin directly in
  MongoDB: register normally as a parent, then in your DB client change that
  user's `role` field from `"parent"` to `"admin"`, log out, log back in.
  A proper CLI/seed-script bootstrap is a good candidate for the next feature
  or a quick standalone addition — flag it if you want it prioritized.
- Admin-created accounts get a temp password shown once in the UI (no email
  service yet to send a real invite link) — swap this out once Communications/Email is built.
- No automated tests yet — will introduce alongside the first module that has
  meaningful business logic to protect (likely Finance or Admissions).
- Mongoose transactions (used in staff/student creation) require MongoDB to
  be a replica set — works on Atlas by default, not on a bare standalone `mongod`.
