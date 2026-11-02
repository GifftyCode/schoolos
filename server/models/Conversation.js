import mongoose from "mongoose";

const participantSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    lastReadAt: { type: Date, default: null },
    /** Messages from the other person this participant hasn't opened yet. */
    unread: { type: Number, default: 0 },
  },
  { _id: false }
);

// One private thread between exactly two people (a guardian and a member of staff) about one student.
// `pairKey` makes "the thread about Ada between Mrs Eze and Mr Ade" unique, so starting it twice
// just continues the first.
const conversationSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    participants: {
      type: [participantSchema],
      validate: { validator: (p) => p.length === 2, message: "A conversation has exactly two people" },
    },
    pairKey: { type: String, required: true, unique: true },
    lastMessageAt: { type: Date, default: Date.now },
    lastMessagePreview: { type: String, default: "" },
    lastSender: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

conversationSchema.index({ "participants.user": 1, lastMessageAt: -1 });

export const pairKeyFor = (studentId, a, b) => `${studentId}:${[String(a), String(b)].sort().join(":")}`;

export default mongoose.model("Conversation", conversationSchema);
