import mongoose from "mongoose";

export const ORGANIZATION_ROLES = ["owner", "admin", "recruiter", "analyst"];

const membershipSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
    },
    role: { type: String, enum: ORGANIZATION_ROLES, required: true },
    status: { type: String, enum: ["active", "revoked"], default: "active" },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, strict: "throw" },
);

membershipSchema.index({ userId: 1, organizationId: 1 }, { unique: true });
membershipSchema.index({ organizationId: 1, status: 1 });

export default mongoose.model("Membership", membershipSchema);
