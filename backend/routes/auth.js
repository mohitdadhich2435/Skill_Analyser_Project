import { randomBytes } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import Membership from "../models/membership.js";
import Organization from "../models/organization.js";
import Session from "../models/session.js";
import User from "../models/user.js";
import { hashPassword, isValidPassword, verifyPassword } from "../lib/password.js";
import {
  clearAuthCookies,
  createSession,
  requireAuth,
  requireCsrf,
  rotateRefreshSession,
  setAuthCookies,
} from "../lib/session.js";

const router = Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many authentication attempts; try again later" },
});

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function validateCredentials({ name, email, password }) {
  if (typeof name !== "string" || name.trim().length < 1 || name.trim().length > 100) {
    return "Name must be between 1 and 100 characters";
  }
  if (!emailPattern.test(normalizeEmail(email)) || normalizeEmail(email).length > 254) {
    return "A valid email address is required";
  }
  if (!isValidPassword(password)) {
    return "Password must be at least 12 characters and no more than 72 UTF-8 bytes";
  }
  return undefined;
}

function serializeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role ?? "jobseeker",
    individualProfile: user.individualProfile ?? {},
  };
}

function createOrganizationSlug(name) {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return `${base || "organization"}-${randomBytes(3).toString("hex")}`;
}

router.post("/register/individual", authRateLimit, async (req, res) => {
  const body = req.body ?? {};
  const error = validateCredentials(body);
  if (error) return res.status(400).json({ error });
  if (body.role && !["jobseeker", "employer", "admin"].includes(body.role)) {
    return res.status(400).json({ error: "Invalid role" });
  }

  const user = await User.create({
    name: body.name.trim(),
    email: normalizeEmail(body.email),
    passwordHash: await hashPassword(body.password),
    role: body.role ?? "jobseeker",
  });
  try {
    const tokens = await createSession(user._id);
    setAuthCookies(res, tokens);
    res.status(201).json({ user: serializeUser(user), csrfToken: tokens.csrfToken });
  } catch (error) {
    await user.deleteOne();
    throw error;
  }
});

router.post("/register/organization", authRateLimit, async (req, res) => {
  const body = req.body ?? {};
  const error = validateCredentials(body);
  if (error) return res.status(400).json({ error });
  if (typeof body.organizationName !== "string" || body.organizationName.trim().length < 2 || body.organizationName.trim().length > 120) {
    return res.status(400).json({ error: "Organization name must be between 2 and 120 characters" });
  }
  if (!["employer", "training_provider"].includes(body.organizationType)) {
    return res.status(400).json({ error: "Organization type must be employer or training_provider" });
  }

  let user;
  let organization;
  try {
    user = await User.create({
      name: body.name.trim(),
      email: normalizeEmail(body.email),
      passwordHash: await hashPassword(body.password),
    });
    organization = await Organization.create({
      name: body.organizationName.trim(),
      slug: createOrganizationSlug(body.organizationName),
      type: body.organizationType,
    });
    await Membership.create({
      userId: user._id,
      organizationId: organization._id,
      role: "owner",
    });
    const tokens = await createSession(user._id);
    setAuthCookies(res, tokens);
    res.status(201).json({
      user: serializeUser(user),
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        type: organization.type,
        role: "owner",
      },
      csrfToken: tokens.csrfToken,
    });
  } catch (error) {
    const cleanup = [];
    if (user) {
      cleanup.push(Membership.deleteMany({ userId: user._id }));
      if (organization) cleanup.push(Organization.deleteOne({ _id: organization._id }));
      cleanup.push(User.deleteOne({ _id: user._id }));
    }
    const cleanupResults = await Promise.allSettled(cleanup);
    if (cleanupResults.some((result) => result.status === "rejected")) {
      console.error("Could not fully roll back organization registration");
    }
    throw error;
  }
});

router.post("/login", authRateLimit, async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = req.body?.password;
  if (!emailPattern.test(email) || email.length > 254 || typeof password !== "string") {
    return res.status(400).json({ error: "Valid email and password are required" });
  }

  const user = await User.findOne({ email }).select("+passwordHash");
  if (!user || user.status !== "active" || !(await verifyPassword(password, user.passwordHash))) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  const tokens = await createSession(user._id);
  setAuthCookies(res, tokens);
  res.json({ user: serializeUser(user), csrfToken: tokens.csrfToken });
});

router.post("/refresh", authRateLimit, async (req, res) => {
  const tokens = await rotateRefreshSession(req);
  if (!tokens) {
    clearAuthCookies(res);
    return res.status(401).json({ error: "Refresh token is invalid or expired" });
  }
  setAuthCookies(res, tokens);
  res.json({ user: serializeUser(tokens.user), csrfToken: tokens.csrfToken });
});

router.get("/me", requireAuth, async (req, res) => {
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

  res.json({ user: serializeUser(req.user), organizations });
});

router.post("/logout", requireAuth, requireCsrf, async (req, res) => {
  await Session.deleteOne({ _id: req.authSession._id });
  clearAuthCookies(res);
  res.status(204).end();
});

router.post("/logout-all", requireAuth, requireCsrf, async (req, res) => {
  await Session.deleteMany({ userId: req.user._id });
  clearAuthCookies(res);
  res.status(204).end();
});

export default router;
