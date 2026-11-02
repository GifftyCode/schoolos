import mongoose from "mongoose";
import ErasureRequest from "../models/ErasureRequest.js";
import Student from "../models/Student.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertCanActFor, buildExport, cancelErasure, decideErasure, erasureBlockers, openErasureRequest, PRIVACY_ADMINS } from "../services/privacy.js";

const sid = (x) => String(x?._id ?? x);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const requestOut = (r) => ({ id: sid(r), subjectId: sid(r.subject), subjectName: r.subjectName, subjectRole: r.subjectRole, requestedByName: r.requestedByName, requestedById: sid(r.requestedBy), reason: r.reason || "", status: r.status, decidedByName: r.decidedByName || "", decidedAt: r.decidedAt || null, decisionNote: r.decisionNote || "", outcome: r.outcome?.erased?.length ? { erased: r.outcome.erased, kept: r.outcome.kept } : null, createdAt: r.createdAt });

/** Whose data I can export or ask to have erased: me, and my children if I'm a guardian. */
export const options = asyncHandler(async (req, res) => {
  const kids = await Student.find({ "guardians.parent": req.user._id }).populate("user", "firstName lastName");
  res.json({ success: true, data: {
    me: { id: sid(req.user), name: `${req.user.firstName} ${req.user.lastName}` },
    children: kids.filter((k) => k.user).map((k) => ({ id: sid(k.user), name: `${k.user.firstName} ${k.user.lastName}`, studentId: k.studentId })),
    admin: PRIVACY_ADMINS.includes(req.user.role),
  } });
});

export const exportFor = asyncHandler(async (req, res) => {
  const id = req.params.userId === "me" ? sid(req.user) : req.params.userId;
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound("Person not found");
  const subject = await User.findById(id);
  if (!subject) throw ApiError.notFound("Person not found");
  await assertCanActFor(req.user, subject);
  const bundle = await buildExport(subject);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="my-data-${sid(subject).slice(-6)}.json"`);
  res.send(JSON.stringify(bundle, null, 2));
});

export const people = asyncHandler(async (req, res) => {
  const q = String(req.query.q || "").trim().slice(0, 60);
  if (q.length < 2) return res.json({ success: true, data: { people: [] } });
  const re = new RegExp(escapeRe(q), "i");
  const found = await User.find({ erasedAt: { $exists: false }, $or: [{ firstName: re }, { lastName: re }, { email: re }] }).sort({ lastName: 1 }).limit(15).select("firstName lastName email role");
  res.json({ success: true, data: { people: found.map((u) => ({ id: sid(u), name: `${u.firstName} ${u.lastName}`, email: u.email, role: u.role })) } });
});

export const open = asyncHandler(async (req, res) => {
  const r = await openErasureRequest(req.user, req.body.subjectId || sid(req.user), req.body.reason);
  res.status(201).json({ success: true, message: "Request sent to the school office", data: { request: requestOut(r) } });
});

export const list = asyncHandler(async (req, res) => {
  const admin = PRIVACY_ADMINS.includes(req.user.role);
  const f = admin ? {} : { requestedBy: req.user._id };
  if (["pending", "completed", "declined", "cancelled"].includes(req.query.status)) f.status = req.query.status;
  const items = await ErasureRequest.find(f).sort({ createdAt: -1 }).limit(100);
  const withBlockers = await Promise.all(items.map(async (r) => {
    const o = requestOut(r);
    if (admin && r.status === "pending") { const s = await User.findById(r.subject); o.blockers = s ? await erasureBlockers(s, req.user) : ["This person no longer exists."]; }
    return o;
  }));
  res.json({ success: true, data: { requests: withBlockers, admin } });
});

export const decide = asyncHandler(async (req, res) => {
  const r = await decideErasure(req.user, req.params.id, req.body);
  res.json({ success: true, message: r.status === "completed" ? "Personal details erased" : "Request declined", data: { request: requestOut(r) } });
});

export const cancel = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { request: requestOut(await cancelErasure(req.user, req.params.id)) } });
});
