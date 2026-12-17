import { Router } from "express";
import { z } from "zod";
import Job from "../models/job.js";
import Skill from "../models/skill.js";
import Application from "../models/application.js";
import { requireAuth } from "../lib/session.js";
import { requireRole } from "../middleware/roles.js";
import { asyncHandler } from "../middleware/errors.js";
import { EDUCATION_LEVELS, INDUSTRIES, JOB_STATUSES } from "../utils/constants.js";
import { computeMatch } from "../utils/scoring.js";

const router = Router();

async function optionalAuth(req, res, next) {
  if (!req.headers.cookie?.includes("skillgap_access=")) return next();
  return requireAuth(req, res, next);
}

function localizeJob(job, lang) {
  const plain = job.toObject ? job.toObject() : { ...job };
  plain.requiredSkills = plain.requiredSkills?.map((item) => ({
    ...item,
    name: item.skillDoc?.name?.[lang] || item.skillDoc?.name?.en || item.skillId,
  }));
  return plain;
}

router.get("/", optionalAuth, asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
  const filter = { status: "open", applicationDeadline: { $gt: new Date() } };
  if (req.query.q) filter.title = { $regex: req.query.q, $options: "i" };
  if (req.query.industry) filter.industry = req.query.industry;
  if (req.query.state) filter["location.state"] = req.query.state;
  if (req.query.city) filter["location.city"] = req.query.city;
  if (req.query.minEducation) filter.minEducation = req.query.minEducation;
  const [jobs, total] = await Promise.all([
    Job.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Job.countDocuments(filter),
  ]);
  const skillIds = [...new Set(jobs.flatMap((job) => job.requiredSkills?.map((item) => item.skillId) || []))];
  const skills = await Skill.find({ skillId: { $in: skillIds } }).lean();
  const skillMap = new Map(skills.map((skill) => [skill.skillId, skill]));
  const lang = req.user?.preferredLanguage || (["hi", "en"].includes(req.query.lang) ? req.query.lang : "en");
  const items = jobs.map((job) => {
    const localized = { ...job, requiredSkills: job.requiredSkills.map((item) => ({
      ...item,
      name: skillMap.get(item.skillId)?.name?.[lang] || skillMap.get(item.skillId)?.name?.en || item.skillId,
    })) };
    if (req.user?.role === "jobseeker" && req.user.profileConfirmed) {
      return { ...localized, matchSummary: computeMatch(req.user, job) };
    }
    return localized;
  });
  res.json({ items, page, limit, total });
}));

router.get("/:id", optionalAuth, asyncHandler(async (req, res) => {
  const job = await Job.findById(req.params.id).lean();
  if (!job) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Job not found" } });
  const skills = await Skill.find({ skillId: { $in: job.requiredSkills.map((item) => item.skillId) } }).lean();
  const skillMap = new Map(skills.map((skill) => [skill.skillId, skill]));
  const lang = req.user?.preferredLanguage || (["hi", "en"].includes(req.query.lang) ? req.query.lang : "en");
  const item = { ...job, requiredSkills: job.requiredSkills.map((item) => ({
    ...item, name: skillMap.get(item.skillId)?.name?.[lang] || skillMap.get(item.skillId)?.name?.en || item.skillId,
  })) };
  if (req.user?.role === "jobseeker" && req.user.profileConfirmed) {
    item.hasApplied = await Application.exists({ jobId: job._id, userId: req.user._id });
    item.matchSummary = computeMatch(req.user, job);
  }
  res.json(item);
}));

const jobSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().max(5000).optional(),
  industry: z.enum(INDUSTRIES),
  minEducation: z.enum(EDUCATION_LEVELS).optional(),
  acceptedTrades: z.array(z.string().max(100)).max(20).optional(),
  minExperienceYears: z.number().int().min(0).max(60).optional(),
  requiredSkills: z.array(z.object({
    skillId: z.string(), requiredLevel: z.number().int().min(1).max(3),
    weight: z.number().int().min(1).max(5), mandatory: z.boolean().optional(),
  })).min(1).max(15),
  location: z.object({ city: z.string().optional(), state: z.string().optional() }).optional(),
  employer: z.object({ name: z.string().optional(), contact: z.string().optional() }).optional(),
  source: z.enum(["curated", "employer"]).optional(),
  status: z.enum(JOB_STATUSES).optional(),
  openings: z.number().int().min(1).optional(),
  applicationDeadline: z.string().datetime(),
  salaryRange: z.object({ min: z.number().min(0).optional(), max: z.number().min(0).optional() }).optional(),
}).strict();

async function validateJobBody(body) {
  const parsed = jobSchema.parse(body);
  if (parsed.applicationDeadline && new Date(parsed.applicationDeadline) <= new Date()) {
    throw Object.assign(new Error("applicationDeadline must be in the future"), { status: 400, codeName: "VALIDATION_ERROR" });
  }
  if (new Set(parsed.requiredSkills.map((item) => item.skillId)).size !== parsed.requiredSkills.length) {
    throw Object.assign(new Error("Duplicate skill IDs are not allowed"), { status: 400, codeName: "VALIDATION_ERROR" });
  }
  const ids = parsed.requiredSkills.map((item) => item.skillId);
  const count = await Skill.countDocuments({ skillId: { $in: ids } });
  if (count !== ids.length) throw Object.assign(new Error("Unknown skill ID"), { status: 400, codeName: "VALIDATION_ERROR" });
  return parsed;
}

router.post("/", ...requireRole("admin", "employer"), asyncHandler(async (req, res) => {
  let data;
  try { data = await validateJobBody(req.body); } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: error.issues[0].message } });
    throw error;
  }
  data.applicationDeadline = new Date(data.applicationDeadline);
  data.postedBy = req.user._id;
  data.source = req.user.role === "admin" ? (data.source || "curated") : "employer";
  if (req.user.role === "employer") data.employer = req.body.employer?.name ? { name: req.body.employer.name } : data.employer;
  const job = await Job.create(data);
  res.status(201).json(job);
}));

router.put("/:id", ...requireRole("admin", "employer"), asyncHandler(async (req, res) => {
  const job = await Job.findById(req.params.id);
  if (!job) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Job not found" } });
  if (req.user.role !== "admin" && String(job.postedBy) !== String(req.user._id)) {
    return res.status(403).json({ error: { code: "FORBIDDEN", message: "This job is not yours" } });
  }
  let data;
  try { data = await validateJobBody(req.body); } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: error.issues[0].message } });
    throw error;
  }
  data.applicationDeadline = new Date(data.applicationDeadline);
  if (req.user.role === "employer") data.source = "employer";
  Object.assign(job, data);
  await job.save();
  res.json(job);
}));

router.patch("/:id/status", ...requireRole("admin", "employer"), asyncHandler(async (req, res) => {
  const job = await Job.findById(req.params.id);
  if (!job) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Job not found" } });
  if (req.user.role !== "admin" && String(job.postedBy) !== String(req.user._id)) {
    return res.status(403).json({ error: { code: "FORBIDDEN", message: "This job is not yours" } });
  }
  if (!JOB_STATUSES.includes(req.body.status)) return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid status" } });
  job.status = req.body.status;
  await job.save();
  res.json(job);
}));

router.delete("/:id", ...requireRole("admin", "employer"), asyncHandler(async (req, res) => {
  const job = await Job.findById(req.params.id);
  if (!job) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Job not found" } });
  if (req.user.role !== "admin" && String(job.postedBy) !== String(req.user._id)) {
    return res.status(403).json({ error: { code: "FORBIDDEN", message: "This job is not yours" } });
  }
  if (await Application.exists({ jobId: job._id })) {
    return res.status(409).json({ error: { code: "JOB_HAS_APPLICATIONS", message: "Close this job instead; it has applications" } });
  }
  await job.deleteOne();
  res.status(204).end();
}));

export default router;
