import mongoose from "mongoose";

// Who did what, when, from where. Append-only: nothing in the app can edit or delete an entry.
// Request bodies are never stored (they hold passwords, health notes, marks); only the route and record ids are.
const auditSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    actorName: { type: String, trim: true, maxlength: 120 },
    actorRole: { type: String, maxlength: 40 },
    /** "change" (a write), "access" (an export or download), "auth" (sign-in events). */
    kind: { type: String, enum: ["change", "access", "auth"], required: true },
    /** First path segment, e.g. "finance" or "boarding". */
    category: { type: String, maxlength: 40, required: true },
    /** e.g. "POST /api/boarding/exeats/:id/decision" */
    action: { type: String, maxlength: 200, required: true },
    method: { type: String, maxlength: 8 },
    targetId: String,
    /** "ok" succeeded, "denied" was refused (401/403), "failed" other errors on writes. */
    outcome: { type: String, enum: ["ok", "denied", "failed"], required: true },
    status: Number,
    ip: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 200 },
    /** Small extras, e.g. the email tried on a failed sign-in. */
    detail: { type: String, maxlength: 200 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

auditSchema.index({ createdAt: -1 });
auditSchema.index({ actor: 1, createdAt: -1 });
auditSchema.index({ category: 1, createdAt: -1 });
auditSchema.index({ outcome: 1, createdAt: -1 });

const refuse = () => { throw new Error("The audit trail can't be changed"); };
for (const op of ["updateOne", "updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"]) auditSchema.pre(op, refuse);
auditSchema.pre("save", function (next) { return this.isNew ? next() : refuse(); });

export default mongoose.model("AuditLog", auditSchema);
