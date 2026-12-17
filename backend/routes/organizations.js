import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import Invitation from "../models/invitation.js";
import Membership from "../models/membership.js";
import User from "../models/user.js";
import { requireAuth, requireCsrf } from "../lib/session.js";
import { requireOrganizationMembership, requireOrganizationRole } from "../middleware/organization.js";

const router = Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const invitationRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many invitation requests; try again later" },
});

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

router.use(requireAuth);

router.get("/", async (req, res) => {
  const memberships = await Membership.find({ userId: req.user._id, status: "active" })
    .populate("organizationId", "name slug type status")
    .lean();
  const organizations = memberships
    .filter((membership) => membership.organizationId?.status === "active")
    .map((membership) => ({
      id: membership.organizationId._id,
      name: membership.organizationId.name,
      slug: membership.organizationId.slug,
      type: membership.organizationId.type,
      role: membership.role,
    }));
  res.json({ organizations });
});

router.post("/invitations/accept", invitationRateLimit, requireCsrf, async (req, res) => {
  const token = req.body?.token;
  if (typeof token !== "string" || token.length < 20 || token.length > 200) {
    return res.status(400).json({ error: "A valid invitation token is required" });
  }

  const invitation = await Invitation.findOne({
    tokenHash: hashToken(token),
    email: req.user.email,
    status: "pending",
    expiresAt: { $gt: new Date() },
  });
  if (!invitation) return res.status(400).json({ error: "Invitation is invalid or expired" });

  const claimed = await Invitation.findOneAndUpdate(
    { _id: invitation._id, status: "pending", expiresAt: { $gt: new Date() } },
    { $set: { status: "accepted", acceptedBy: req.user._id } },
    { new: true },
  );
  if (!claimed) return res.status(400).json({ error: "Invitation is invalid or expired" });

  try {
    await Membership.create({
      userId: req.user._id,
      organizationId: invitation.organizationId,
      role: invitation.role,
      invitedBy: invitation.invitedBy,
    });
  } catch (error) {
    await Invitation.updateOne(
      { _id: invitation._id, status: "accepted", acceptedBy: req.user._id },
      { $set: { status: "pending" }, $unset: { acceptedBy: 1 } },
    );
    throw error;
  }

  res.status(201).json({
    organizationId: invitation.organizationId,
    role: invitation.role,
  });
});

router.use("/:organizationId", requireOrganizationMembership);

router.get("/:organizationId/members", async (req, res) => {
  const memberships = await Membership.find({
    organizationId: req.organization._id,
    status: "active",
  })
    .populate("userId", "name email")
    .lean();
  res.json({
    members: memberships.map((membership) => ({
      id: membership._id,
      user: membership.userId
        ? { id: membership.userId._id, name: membership.userId.name, email: membership.userId.email }
        : null,
      role: membership.role,
      joinedAt: membership.createdAt,
    })),
  });
});

router.post(
  "/:organizationId/invitations",
  invitationRateLimit,
  requireCsrf,
  requireOrganizationRole("owner", "admin"),
  async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const role = req.body?.role;
    if (!emailPattern.test(email) || email.length > 254) {
      return res.status(400).json({ error: "A valid email address is required" });
    }
    if (!["admin", "recruiter", "analyst"].includes(role)) {
      return res.status(400).json({ error: "Role must be admin, recruiter, or analyst" });
    }
    if (role === "admin" && req.membership.role !== "owner") {
      return res.status(403).json({ error: "Only an owner can invite an admin" });
    }

    const invitedUser = await User.findOne({ email }).select("_id");
    const existingMembership = invitedUser
      ? await Membership.exists({
          organizationId: req.organization._id,
          status: "active",
          userId: invitedUser._id,
        })
      : false;
    if (existingMembership) return res.status(409).json({ error: "This user is already a member" });

    await Invitation.deleteMany({
      organizationId: req.organization._id,
      email,
      status: "pending",
    });
    const invitationToken = randomBytes(32).toString("base64url");
    const invitation = await Invitation.create({
      organizationId: req.organization._id,
      email,
      role,
      tokenHash: hashToken(invitationToken),
      invitedBy: req.user._id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    res.status(201).json({
      invitation: {
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        expiresAt: invitation.expiresAt,
      },
      invitationToken,
    });
  },
);

export default router;
