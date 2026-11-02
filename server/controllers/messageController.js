import mongoose from "mongoose";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import Student from "../models/Student.js";
import User from "../models/User.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { contactsFor, isParticipant, reply, startConversation } from "../services/messaging.js";

const sid = (x) => String(x?._id ?? x);

const toMessage = (m) => ({ _id: m._id, sender: sid(m.sender), body: m.body, createdAt: m.createdAt });

/** Shape a conversation for one viewer: who the other person is, and whether anything is unread. */
async function toItems(conversations, me) {
  const otherIds = conversations.map((c) => sid(c.participants.find((p) => sid(p.user) !== sid(me)).user));
  const [people, students] = await Promise.all([
    User.find({ _id: { $in: otherIds } }).select("firstName lastName role"),
    Student.find({ _id: { $in: conversations.map((c) => c.student) } }).populate("user", "firstName lastName").populate("class", "name"),
  ]);
  const pById = new Map(people.map((p) => [sid(p), p]));
  const sById = new Map(students.map((s) => [sid(s), s]));
  return conversations.map((c) => {
    const mine = c.participants.find((p) => sid(p.user) === sid(me));
    const other = pById.get(sid(c.participants.find((p) => sid(p.user) !== sid(me)).user));
    const s = sById.get(sid(c.student));
    return {
      _id: c._id,
      with: other ? { id: sid(other), name: `${other.firstName} ${other.lastName}`, role: other.role } : { id: "", name: "Former user", role: "" },
      student: s ? { id: sid(s), name: `${s.user.firstName} ${s.user.lastName}`, className: s.class?.name ?? "" } : { id: "", name: "Student", className: "" },
      lastMessageAt: c.lastMessageAt,
      lastMessagePreview: c.lastMessagePreview,
      lastFromMe: sid(c.lastSender) === sid(me),
      unread: mine?.unread ?? 0,
    };
  });
}

const unreadFilter = (user) => ({ participants: { $elemMatch: { user: user._id, unread: { $gt: 0 } } } });

async function mine(req) {
  const c = mongoose.isValidObjectId(req.params.id) ? await Conversation.findById(req.params.id) : null;
  // Someone else's thread is simply "not found": its existence isn't revealed.
  if (!c || !isParticipant(c, req.user)) throw ApiError.notFound("Conversation not found");
  return c;
}

// GET /api/messages/contacts
export const contacts = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { contacts: await contactsFor(req.user) } });
});

// GET /api/messages/unread-count — polled
export const unreadCount = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { unread: await Conversation.countDocuments(unreadFilter(req.user)) } });
});

// GET /api/messages/conversations?limit=
export const listConversations = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const docs = await Conversation.find({ "participants.user": req.user._id }).sort({ lastMessageAt: -1 }).limit(limit);
  res.json({ success: true, data: { conversations: await toItems(docs, req.user), unread: await Conversation.countDocuments(unreadFilter(req.user)) } });
});

// POST /api/messages/conversations  { studentId, recipientId, body }
export const start = asyncHandler(async (req, res) => {
  const { conversation, message } = await startConversation(req.user, req.body);
  const [item] = await toItems([conversation], req.user);
  res.status(201).json({ success: true, message: "Message sent", data: { conversation: item, message: toMessage(message) } });
});

// GET /api/messages/conversations/:id?before=&limit=  — newest page, oldest first for reading
export const thread = asyncHandler(async (req, res) => {
  const c = await mine(req);
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const filter = { conversation: c._id, ...(req.query.before ? { createdAt: { $lt: new Date(req.query.before) } } : {}) };
  const found = await Message.find(filter).sort({ createdAt: -1 }).limit(limit + 1);
  const [item] = await toItems([c], req.user);
  res.json({ success: true, data: { conversation: item, messages: found.slice(0, limit).reverse().map(toMessage), hasMore: found.length > limit } });
});

// POST /api/messages/conversations/:id/messages  { body }
export const send = asyncHandler(async (req, res) => {
  const c = await mine(req);
  const message = await reply(req.user, c, req.body.body);
  res.status(201).json({ success: true, message: "Message sent", data: { message: toMessage(message) } });
});

// POST /api/messages/conversations/:id/read
export const markRead = asyncHandler(async (req, res) => {
  const c = await mine(req);
  await Conversation.updateOne(
    { _id: c._id },
    { $set: { "participants.$[me].lastReadAt": new Date(), "participants.$[me].unread": 0 } },
    { arrayFilters: [{ "me.user": req.user._id }] }
  );
  res.json({ success: true, data: { unread: await Conversation.countDocuments(unreadFilter(req.user)) } });
});
