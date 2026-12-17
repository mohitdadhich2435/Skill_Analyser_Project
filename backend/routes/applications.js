import { Router } from "express";
import { z } from "zod";
import Application from "../models/application.js";
import Job from "../models/job.js";
import { requireRole } from "../middleware/roles.js";
import { asyncHandler } from "../middleware/errors.js";
import { computeMatch } from "../utils/scoring.js";

const router = Router();

router.post("/jobs/:id/apply", ...requireRole("jobseeker"), asyncHandler(async (req, res) => {
  if (!req.user.profileConfirmed) return res.status(400).json({ error: { code: "PROFILE_INCOMPLETE", message: "Complete and confirm your profile first" } });
  const job = await Job.findById(req.params.id);
  if (!job) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Job not found" } });
  if (job.status !== "open" || !job.applicationDeadline || job.applicationDeadline <= new Date()) {
    return res.status(409).json({ error: { code: "JOB_NOT_OPEN", message: "This job is not open for applications" } });
  }
  const coverNote = typeof req.body.coverNote === "string" ? req.body.coverNote.slice(0, 500) : "";
  const result = computeMatch(req.user, job);
  try {
    const application = await Application.create({
      jobId: job._id, userId: req.user._id, employerId: job.postedBy,
      coverNote,
      matchSnapshot: {
        matchScore: result.matchScore, eligible: result.eligible, factors: result.factors,
        missingMandatory: result.missingMandatory,
      },
      statusHistory: [{ status: "applied", by: req.user._id }],
    });
    res.status(201).json(application);
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ error: { code: "ALREADY_APPLIED", message: "You have already applied to this job" } });
    throw error;
  }
}));

router.get("/applications/mine", ...requireRole("jobseeker"), asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
  const filter = { userId: req.user._id };
  const [items, total] = await Promise.all([
    Application.find(filter).populate("jobId", "title location industry status employer").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Application.countDocuments(filter),
  ]);
  res.json({ items, page, limit, total });
}));

router.patch("/applications/:id/withdraw", ...requireRole("jobseeker"), asyncHandler(async (req, res) => {
  const application = await Application.findOne({ _id: req.params.id, userId: req.user._id });
  if (!application) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Application not found" } });
  if (application.status === "withdrawn") return res.status(409).json({ error: { code: "ALREADY_WITHDRAWN", message: "Application is already withdrawn" } });
  application.status = "withdrawn";
  application.statusHistory.push({ status: "withdrawn", by: req.user._id });
  await application.save();
  res.json(application);
}));

export default router;
