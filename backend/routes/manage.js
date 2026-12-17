import { Router } from "express";
import Job from "../models/job.js";
import Application from "../models/application.js";
import { requireRole } from "../middleware/roles.js";
import { asyncHandler } from "../middleware/errors.js";
import { computeMatch } from "../utils/scoring.js";

const router = Router();

router.get("/manage/jobs", ...requireRole("admin", "employer"), asyncHandler(async (req, res) => {
  const filter = req.user.role === "admin" ? {} : { postedBy: req.user._id };
  const jobs = await Job.find(filter).sort({ createdAt: -1 }).lean();
  const counts = await Application.aggregate([{ $match: { jobId: { $in: jobs.map((job) => job._id) }, status: { $ne: "withdrawn" } } }, { $group: { _id: "$jobId", count: { $sum: 1 } } }]);
  const countMap = new Map(counts.map((item) => [String(item._id), item.count]));
  res.json({ items: jobs.map((job) => ({ ...job, applicantCount: countMap.get(String(job._id)) || 0 })), page: 1, limit: jobs.length, total: jobs.length });
}));

router.get("/manage/jobs/:jobId/applicants", ...requireRole("admin", "employer"), asyncHandler(async (req, res) => {
  const job = await Job.findById(req.params.jobId).lean();
  if (!job) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Job not found" } });
  if (req.user.role !== "admin" && String(job.postedBy) !== String(req.user._id)) {
    return res.status(403).json({ error: { code: "FORBIDDEN", message: "This job is not yours" } });
  }
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
  const filter = { jobId: job._id };
  if (req.query.status) filter.status = req.query.status;
  else filter.status = { $ne: "withdrawn" };
  const [items, total] = await Promise.all([
    Application.find(filter).populate("userId", "name email education experienceYears skills preferredLocation")
      .sort({ "matchSnapshot.matchScore": -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Application.countDocuments(filter),
  ]);
  res.json({ items, page, limit, total });
}));

router.patch("/manage/applications/:id/status", ...requireRole("admin", "employer"), asyncHandler(async (req, res) => {
  const allowed = ["shortlisted","interview","rejected","hired"];
  if (!allowed.includes(req.body.status)) return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid application status" } });
  const application = await Application.findById(req.params.id).populate("jobId");
  if (!application) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Application not found" } });
  if (req.user.role !== "admin" && String(application.jobId.postedBy) !== String(req.user._id)) {
    return res.status(403).json({ error: { code: "FORBIDDEN", message: "This application is not yours" } });
  }
  if (application.status === "withdrawn") return res.status(409).json({ error: { code: "WITHDRAWN_APPLICATION", message: "Cannot change a withdrawn application" } });
  application.status = req.body.status;
  application.statusHistory.push({ status: req.body.status, by: req.user._id });
  await application.save();
  res.json(application);
}));

router.get("/manage/applications/:id", ...requireRole("admin", "employer"), asyncHandler(async (req, res) => {
  const application = await Application.findById(req.params.id).populate("jobId").populate("userId", "name email education experienceYears skills preferredLocation");
  if (!application) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Application not found" } });
  if (req.user.role !== "admin" && String(application.jobId.postedBy) !== String(req.user._id)) {
    return res.status(403).json({ error: { code: "FORBIDDEN", message: "This application is not yours" } });
  }
  const liveMatch = computeMatch(application.userId, application.jobId);
  res.json({ application, liveMatch });
}));

export default router;
