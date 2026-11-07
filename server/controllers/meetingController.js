import { asyncHandler } from "../utils/asyncHandler.js";
import { availableFor, book, cancelSession, createSession, sessionsForHost, unbook } from "../services/meetings.js";

// GET /api/meetings/mine?scope=all   (hosts: teachers and leaders)
export const mine = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { sessions: await sessionsForHost(req.user, { all: req.query.scope === "all" }) } });
});

// POST /api/meetings
export const create = asyncHandler(async (req, res) => {
  const session = await createSession(req.user, req.body);
  res.status(201).json({ success: true, message: "Session created", data: { id: session._id, slots: session.slots.length } });
});

// POST /api/meetings/:id/cancel
export const cancel = asyncHandler(async (req, res) => {
  await cancelSession(req.user, req.params.id);
  res.json({ success: true, message: "Session cancelled" });
});

// GET /api/meetings/available   (parents)
export const available = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { children: await availableFor(req.user) } });
});

// POST /api/meetings/:id/book   (parents)
export const bookSlot = asyncHandler(async (req, res) => {
  await book(req.user, req.params.id, req.body);
  res.status(201).json({ success: true, message: "Meeting booked" });
});

// POST /api/meetings/:id/unbook
export const unbookSlot = asyncHandler(async (req, res) => {
  await unbook(req.user, req.params.id, req.body);
  res.json({ success: true, message: "Meeting cancelled" });
});
