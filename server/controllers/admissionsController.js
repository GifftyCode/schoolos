import Application from "../models/Application.js";
import SchoolSettings from "../models/SchoolSettings.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { enrollFromApplication } from "../utils/enrollApplicant.js";
import { parsePagination, paginatedResponse } from "../utils/pagination.js";
import { ROLES } from "../utils/roles.js";

const STAFF_ROLES = [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.ADMISSIONS_OFFICER];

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

// PATCH /api/admissions/:id/documents — toggle the document checklist
export const updateDocumentsChecklist = asyncHandler(async (req, res) => {
  assertStaff(req.user);
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");

  application.documentsChecklist = req.body.documentsChecklist;
  const allSubmitted = application.documentsChecklist.every((d) => d.submitted);
  if (!allSubmitted && application.status === "under_review") {
    application.status = "documents_required";
    application.pushTimeline("documents_required", "Missing documents flagged", req.user._id);
  } else {
    application.pushTimeline(application.status, "Document checklist updated", req.user._id);
  }
  await application.save();

  res.json({ success: true, message: "Documents updated", data: { application } });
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

// PATCH /api/admissions/:id/interview — schedule/update the interview
export const scheduleInterview = asyncHandler(async (req, res) => {
  assertStaff(req.user);
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");

  application.interview = req.body;
  application.status = "interview_scheduled";
  application.pushTimeline("interview_scheduled", `Interview scheduled for ${new Date(req.body.scheduledAt).toLocaleString()}`, req.user._id);
  await application.save();

  res.json({ success: true, message: "Interview scheduled", data: { application } });
});

// PATCH /api/admissions/:id/assessment — schedule/record the entrance assessment
export const scheduleAssessment = asyncHandler(async (req, res) => {
  assertStaff(req.user);
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");

  application.assessment = { ...application.assessment, ...req.body };
  application.status = "assessment_scheduled";
  application.pushTimeline("assessment_scheduled", "Entrance assessment scheduled/recorded", req.user._id);
  await application.save();

  res.json({ success: true, message: "Assessment updated", data: { application } });
});

// PATCH /api/admissions/:id/decision — accept/waitlist/reject
export const recordDecision = asyncHandler(async (req, res) => {
  assertStaff(req.user);
  const application = await Application.findById(req.params.id);
  if (!application) throw ApiError.notFound("Application not found");

  const { outcome, notes } = req.body;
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
