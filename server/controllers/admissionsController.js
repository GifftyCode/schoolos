import Application from "../models/Application.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { enrollFromApplication } from "../utils/enrollApplicant.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { saveUpload, deleteStored, openStored } from "../services/storage.js";
import { ROLES } from "../utils/roles.js";

const STAFF_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.ADMISSIONS_OFFICER];

// Rough linear ordering used only to decide whether a scheduling action
// (interview/assessment) should auto-advance `status` forward. Prevents,
// e.g., marking an interview "completed" after a decision has already been
// made from silently regressing the application back to "interview_scheduled".
const STATUS_ORDER = [
  "draft", "submitted", "under_review", "documents_required",
  "interview_scheduled", "assessment_scheduled",
  "accepted", "waitlisted", "rejected", "withdrawn", "enrolled",
];
function advanceStatusIfForward(application, targetStatus) {
  if (STATUS_ORDER.indexOf(targetStatus) > STATUS_ORDER.indexOf(application.status)) {
    application.status = targetStatus;
    return true;
  }
  return false;
}

function assertOwnerOrStaff(user, application) {
  if (STAFF_ROLES.includes(user.role)) return;
  // application.applicant may be a raw ObjectId (most actions) or a
  // populated User document (getApplication populates it for the response)
  // — .toString() on a populated document does NOT equal the id string, so
  // this has to check both shapes explicitly rather than assuming one.
  const applicantId = application.applicant._id
    ? application.applicant._id.toString()
    : application.applicant.toString();
  if (user.role === ROLES.PARENT && applicantId === user._id.toString()) return;
  throw ApiError.forbidden("You do not have access to this application");
}

// POST /api/admissions — parent starts a new (draft) application
export const createApplication = asyncHandler(async (req, res) => {
  const settings = await SchoolSettings.getSettings();

  const application = await Application.create({
    ...req.body,
    applicant: req.user._id,
    applicationFee: { amount: settings.admissionsApplicationFee, currency: settings.currency, status: "unpaid" },
  });
  application.pushTimeline("draft", "Application started", req.user._id);
  await application.save();

  res.status(201).json({ success: true, message: "Application started", data: { application } });
});

// GET /api/admissions?status=&yearGroup=&search=&page=&limit=
export const listApplications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { status, yearGroup, search } = req.query;

  const filter = {};
  if (req.user.role === ROLES.PARENT) {
    filter.applicant = req.user._id;
  } else if (!STAFF_ROLES.includes(req.user.role)) {
    throw ApiError.forbidden();
  }

  if (status) filter.status = status;
  if (yearGroup) filter.yearGroupApplyingFor = yearGroup;
  if (search) {
    filter.$or = [
      { studentFirstName: { $regex: search, $options: "i" } },
      { studentLastName: { $regex: search, $options: "i" } },
    ];
  }

  const [items, total] = await Promise.all([
    Application.find(filter)
      .populate("applicant", "firstName lastName email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Application.countDocuments(filter),
  ]);

  res.json({ success: true, data: paginatedResponse({ items, total, page, limit }) });
});

// GET /api/admissions/summary — dashboard counts (staff only), real aggregation, no hardcoded numbers
export const getAdmissionsSummary = asyncHandler(async (req, res) => {
  if (!STAFF_ROLES.includes(req.user.role)) throw ApiError.forbidden();

  const results = await Application.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]);
  const counts = Object.fromEntries(results.map((r) => [r._id, r.count]));
  const total = results.reduce((sum, r) => sum + r.count, 0);

  res.json({
    success: true,
    data: {
      total,
      submitted: counts.submitted || 0,
      underReview: counts.under_review || 0,
      documentsRequired: counts.documents_required || 0,
      interviewScheduled: counts.interview_scheduled || 0,
      assessmentScheduled: counts.assessment_scheduled || 0,
      accepted: counts.accepted || 0,
      waitlisted: counts.waitlisted || 0,
      rejected: counts.rejected || 0,
      withdrawn: counts.withdrawn || 0,
      enrolled: counts.enrolled || 0,
      draft: counts.draft || 0,
    },
  });
});

// GET /api/admissions/:id
export const getApplication = asyncHandler(async (req, res) => {
  const application = await Application.findById(req.params.id)
    .populate("applicant", "firstName lastName email phone")
    .populate("enrolledStudent", "studentId");
  if (!application) throw ApiError.notFound("Application not found");
  assertOwnerOrStaff(req.user, application);
  res.json({ success: true, data: { application } });
});

// PATCH /api/admissions/:id — edit draft fields (owner, draft status only)
export const updateApplication = asyncHandler(async (req, res) => {
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");
  assertOwnerOrStaff(req.user, application);
  if (application.status !== "draft") {
    throw ApiError.badRequest("Only draft applications can be edited — submitted applications are locked");
  }

  Object.assign(application, req.body);
  await application.save();
  res.json({ success: true, message: "Application updated", data: { application } });
});

// PATCH /api/admissions/:id/submit — parent, draft -> submitted
export const submitApplication = asyncHandler(async (req, res) => {
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");
  assertOwnerOrStaff(req.user, application);
  if (application.status !== "draft") throw ApiError.badRequest("This application has already been submitted");

  application.status = "submitted";
  application.submittedAt = new Date();
  application.pushTimeline("submitted", "Application submitted for review", req.user._id);
  await application.save();

  res.json({ success: true, message: "Application submitted", data: { application } });
});

// PATCH /api/admissions/:id/withdraw — parent, any time before enrolled
export const withdrawApplication = asyncHandler(async (req, res) => {
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");
  assertOwnerOrStaff(req.user, application);
  if (["enrolled", "withdrawn"].includes(application.status)) {
    throw ApiError.badRequest("This application can no longer be withdrawn");
  }

  application.status = "withdrawn";
  application.pushTimeline("withdrawn", "Withdrawn by applicant", req.user._id);
  await application.save();

  res.json({ success: true, message: "Application withdrawn", data: { application } });
});

// --- Staff-only actions below ---

function assertStaff(user) {
  if (!STAFF_ROLES.includes(user.role)) throw ApiError.forbidden();
}

// PATCH /api/admissions/:id/review — moves submitted/documents_required -> under_review
export const startReview = asyncHandler(async (req, res) => {
  assertStaff(req.user);
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");
  if (!["submitted", "documents_required"].includes(application.status)) {
    throw ApiError.badRequest("This application isn't awaiting review");
  }

  application.status = "under_review";
  application.pushTimeline("under_review", req.body.note || "Review started", req.user._id);
  await application.save();

  res.json({ success: true, message: "Marked as under review", data: { application } });
});

// GET /api/admissions/schedule?type=interview|assessment&upcomingOnly=true
// Staff-facing record of scheduled meetings — answers "what interviews/
// assessments do we have coming up across every application," not just
// whatever's inside one application's detail view.
export const getSchedule = asyncHandler(async (req, res) => {
  assertStaff(req.user);
  const { type = "interview", upcomingOnly } = req.query;
  if (!["interview", "assessment"].includes(type)) throw ApiError.badRequest("type must be interview or assessment");

  const field = type;
  const filter = { [`${field}.scheduledAt`]: { $exists: true, $ne: null } };
  if (upcomingOnly === "true") {
    filter[`${field}.completed`] = false;
  }

  const items = await Application.find(filter)
    .populate("applicant", "firstName lastName email phone")
    .sort({ [`${field}.scheduledAt`]: 1 })
    .select(`studentFirstName studentLastName yearGroupApplyingFor status applicant ${field}`);

  res.json({ success: true, data: { items } });
});

// PATCH /api/admissions/:id/documents — staff verify actual receipt (the
// authoritative record recordDecision checks). Merges by document name so
// this never clobbers the parent's submittedByParent flags.
export const updateDocumentsChecklist = asyncHandler(async (req, res) => {
  assertStaff(req.user);
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");

  const updates = new Map(req.body.documentsChecklist.map((d) => [d.name, d.verifiedByStaff]));
  application.documentsChecklist = application.documentsChecklist.map((d) =>
    updates.has(d.name) ? { name: d.name, submittedByParent: d.submittedByParent, verifiedByStaff: updates.get(d.name) } : d
  );

  const allVerified = application.documentsChecklist.every((d) => d.verifiedByStaff);
  if (!allVerified && application.status === "under_review") {
    application.status = "documents_required";
    application.pushTimeline("documents_required", "Missing documents flagged", req.user._id);
  } else {
    application.pushTimeline(application.status, "Document verification updated", req.user._id);
  }
  await application.save();

  res.json({ success: true, message: "Documents updated", data: { application } });
});

// PATCH /api/admissions/:id/documents/parent — parent self-reports they've
// provided a document. A real action for them to take, not a substitute
// for staff verification (recordDecision never checks this flag).
export const updateParentDocumentsChecklist = asyncHandler(async (req, res) => {
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");
  if (req.user.role !== ROLES.PARENT || application.applicant.toString() !== req.user._id.toString()) {
    throw ApiError.forbidden("You do not have access to this application");
  }

  const updates = new Map(req.body.documentsChecklist.map((d) => [d.name, d.submittedByParent]));
  application.documentsChecklist = application.documentsChecklist.map((d) =>
    updates.has(d.name) ? { name: d.name, submittedByParent: updates.get(d.name), verifiedByStaff: d.verifiedByStaff } : d
  );
  application.pushTimeline(application.status, "Applicant updated document submission status", req.user._id);
  await application.save();

  res.json({ success: true, message: "Documents updated", data: { application } });
});

// POST /api/admissions/:id/documents/:name/upload — parent uploads the actual
// file for one checklist item. Multer has already saved it to disk (see
// middleware/upload.js) by the time this runs; this just records the
// metadata and marks it provided. Re-uploading replaces the old file and
// resets verifiedByStaff — a new file genuinely needs re-checking.
export const uploadDocumentFile = asyncHandler(async (req, res) => {
  const application = await Application.findById(req.params.id).select("+documentsChecklist.filePath");
  if (!application) throw ApiError.notFound("Application not found");
  if (req.user.role !== ROLES.PARENT || application.applicant.toString() !== req.user._id.toString()) {
    throw ApiError.forbidden("You do not have access to this application");
  }
  if (!req.file) throw ApiError.badRequest("No file was uploaded");

  const docName = decodeURIComponent(req.params.name);
  const item = application.documentsChecklist.find((d) => d.name === docName);
  if (!item) throw ApiError.notFound("That document isn't part of this application's checklist");

  await deleteStored(item.filePath); // remove the previous file, if any, before recording the new one

  item.fileName = req.file.originalname;
  item.filePath = await saveUpload(req.file, `admissions/${application._id}`);
  item.fileSize = req.file.size;
  item.uploadedAt = new Date();
  item.submittedByParent = true;
  item.verifiedByStaff = false; // a new file needs fresh verification

  application.pushTimeline(application.status, `Document uploaded: ${docName}`, req.user._id);
  await application.save();

  res.json({ success: true, message: "Document uploaded", data: { application } });
});

// POST /api/admissions/:id/documents/:name/upload/staff — staff digitizing a
// document that arrived some other way (in person, email, scan). Staff
// uploading it directly IS the verification — there's no one else to check
// it — so this sets verifiedByStaff=true immediately, unlike the parent
// upload path which always resets verification for a fresh file.
export const uploadDocumentFileByStaff = asyncHandler(async (req, res) => {
  assertStaff(req.user);
  const application = await Application.findById(req.params.id).select("+documentsChecklist.filePath");
  if (!application) throw ApiError.notFound("Application not found");
  if (!req.file) throw ApiError.badRequest("No file was uploaded");

  const docName = decodeURIComponent(req.params.name);
  const item = application.documentsChecklist.find((d) => d.name === docName);
  if (!item) throw ApiError.notFound("That document isn't part of this application's checklist");

  await deleteStored(item.filePath);

  item.fileName = req.file.originalname;
  item.filePath = await saveUpload(req.file, `admissions/${application._id}`);
  item.fileSize = req.file.size;
  item.uploadedAt = new Date();
  item.submittedByParent = true; // received via an alternate channel, being digitized by staff
  item.verifiedByStaff = true;

  application.pushTimeline(application.status, `Document uploaded by school staff: ${docName}`, req.user._id);
  await application.save();

  res.json({ success: true, message: "Document uploaded", data: { application } });
});

// GET /api/admissions/:id/documents/:name/download — authenticated download,
// not a public static file route, since these can be sensitive documents.
export const downloadDocumentFile = asyncHandler(async (req, res) => {
  const application = await Application.findById(req.params.id).select("+documentsChecklist.filePath");
  if (!application) throw ApiError.notFound("Application not found");
  assertOwnerOrStaff(req.user, application);

  const docName = decodeURIComponent(req.params.name);
  const item = application.documentsChecklist.find((d) => d.name === docName);
  if (!item || !item.filePath) throw ApiError.notFound("No file has been uploaded for this document yet");

  let file;
  try {
    file = await openStored(item.filePath);
  } catch {
    throw ApiError.notFound("The stored file could not be found. Ask the school to re-upload it.");
  }
  const safeName = encodeURIComponent(item.fileName || docName);
  res.setHeader("Content-Type", file.contentType);
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${safeName}`);
  res.setHeader("Cache-Control", "private, no-store");
  file.stream.on("error", () => res.destroy());
  file.stream.pipe(res);
});

// GET /api/admissions/my-documents — parent's own uploaded documents,
// aggregated across all their applications. Gives real purpose to the
// "Documents" sidebar item.
export const listMyDocuments = asyncHandler(async (req, res) => {
  if (req.user.role !== ROLES.PARENT) throw ApiError.forbidden();

  const applications = await Application.find({ applicant: req.user._id })
    .select("studentFirstName studentLastName status documentsChecklist");

  const documents = [];
  for (const app of applications) {
    for (const doc of app.documentsChecklist) {
      if (doc.fileName) {
        documents.push({
          applicationId: app._id,
          studentName: `${app.studentFirstName} ${app.studentLastName}`,
          applicationStatus: app.status,
          documentName: doc.name,
          fileName: doc.fileName,
          fileSize: doc.fileSize,
          uploadedAt: doc.uploadedAt,
          verifiedByStaff: doc.verifiedByStaff,
        });
      }
    }
  }
  documents.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));

  res.json({ success: true, data: { documents } });
});

// PATCH /api/admissions/:id/fee — mark the application fee paid/waived/unpaid
export const updateFeeStatus = asyncHandler(async (req, res) => {
  assertStaff(req.user);
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");

  application.applicationFee.status = req.body.status;
  application.applicationFee.paidAt = req.body.status === "paid" ? new Date() : null;
  application.applicationFee.markedBy = req.user._id;
  application.pushTimeline(application.status, `Application fee marked ${req.body.status}`, req.user._id);
  await application.save();

  res.json({ success: true, message: "Fee status updated", data: { application } });
});

// PATCH /api/admissions/:id/interview — schedule, update, or mark completed
export const scheduleInterview = asyncHandler(async (req, res) => {
  assertStaff(req.user);
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");

  const wasScheduled = Boolean(application.interview?.scheduledAt);
  application.interview = req.body;

  if (req.body.completed) {
    application.pushTimeline(application.status, `Interview marked completed${req.body.outcome ? `: ${req.body.outcome}` : ""}`, req.user._id);
  } else if (advanceStatusIfForward(application, "interview_scheduled")) {
    application.pushTimeline("interview_scheduled", `Interview scheduled for ${new Date(req.body.scheduledAt).toLocaleString()}`, req.user._id);
  } else {
    application.pushTimeline(application.status, wasScheduled ? "Interview details updated" : "Interview scheduled", req.user._id);
  }
  await application.save();

  res.json({ success: true, message: "Interview updated", data: { application } });
});

// PATCH /api/admissions/:id/assessment — schedule, record score, or mark completed
export const scheduleAssessment = asyncHandler(async (req, res) => {
  assertStaff(req.user);
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");

  application.assessment = { ...application.assessment.toObject(), ...req.body };

  if (req.body.completed) {
    const { score, passMark } = application.assessment;
    const result = score !== null && passMark !== null ? (score >= passMark ? "passed" : "did not meet the pass mark") : "recorded";
    application.pushTimeline(application.status, `Assessment marked completed — ${result}`, req.user._id);
  } else if (advanceStatusIfForward(application, "assessment_scheduled")) {
    application.pushTimeline("assessment_scheduled", "Entrance assessment scheduled", req.user._id);
  } else {
    application.pushTimeline(application.status, "Assessment details updated", req.user._id);
  }
  await application.save();

  res.json({ success: true, message: "Assessment updated", data: { application } });
});

// PATCH /api/admissions/:id/decision — accept/waitlist/reject
export const recordDecision = asyncHandler(async (req, res) => {
  assertStaff(req.user);
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");

  const { outcome, notes, override } = req.body;

  // Real readiness gate for acceptance — not just a status label change.
  // Skippable via `override` for legitimate exceptions (e.g. a sibling
  // admission that doesn't need an interview), but the check runs by default.
  if (outcome === "accepted" && !override) {
    const reasons = [];
    if (application.documentsChecklist.some((d) => !d.verifiedByStaff)) {
      reasons.push("not all required documents have been verified as received");
    }
    if (application.interview?.scheduledAt && !application.interview.completed) {
      reasons.push("the interview has not been marked completed");
    }
    if (application.assessment?.scheduledAt && !application.assessment.completed) {
      reasons.push("the entrance assessment has not been marked completed");
    }
    if (
      application.assessment?.completed &&
      application.assessment.score !== null &&
      application.assessment.passMark !== null &&
      application.assessment.score < application.assessment.passMark
    ) {
      reasons.push("the recorded assessment score is below the pass mark");
    }
    if (reasons.length > 0) {
      throw ApiError.badRequest(
        `Cannot accept yet — ${reasons.join("; ")}. Resolve these first, or confirm the override.`
      );
    }
  }

  application.decision = { outcome, notes, decidedBy: req.user._id, decidedAt: new Date() };
  application.status = outcome;
  application.pushTimeline(outcome, notes || `Decision: ${outcome}`, req.user._id);
  await application.save();

  res.json({ success: true, message: `Application marked as ${outcome}`, data: { application } });
});

// PATCH /api/admissions/:id/offer-response — parent accepts/declines an offer.
// Accepting triggers real enrollment (creates the Student record).
export const respondToOffer = asyncHandler(async (req, res) => {
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");
  assertOwnerOrStaff(req.user, application);
  if (application.status !== "accepted") {
    throw ApiError.badRequest("This application does not have an active offer to respond to");
  }

  application.offerResponse = { accepted: req.body.accepted, respondedAt: new Date() };

  if (req.body.accepted) {
    await application.save();
    const { student, credentials } = await enrollFromApplication(application);
    return res.json({
      success: true,
      message: "Offer accepted — student enrolled",
      data: { application, student, credentials },
    });
  }

  application.status = "withdrawn";
  application.pushTimeline("withdrawn", "Offer declined by applicant", req.user._id);
  await application.save();

  res.json({ success: true, message: "Offer declined", data: { application } });
});
