import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import Skill from "../models/skill.js";
import { requireRole } from "../middleware/roles.js";
import { asyncHandler } from "../middleware/errors.js";
import { analyzeProfileSkills, extractProfile, transcribe } from "../services/profileExtractor.js";

const router = Router();
const aiLimit = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many AI requests" } } });

const upload = multer({
  dest: os.tmpdir(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null || undefined, [".webm", ".ogg", ".mp3", ".wav", ".m4a"].includes(ext));
  },
});

const profileSchema = z.object({
  education: z.object({ level: z.enum(["none","class10","class12","iti","diploma","graduate"]), trade: z.string().max(100).optional() }),
  experienceYears: z.number().int().min(0).max(60),
  careerInterests: z.array(z.enum(["solar","ev","electrical","renewable","other"])).max(10),
  preferredLocation: z.object({ city: z.string().max(100).optional().default(""), state: z.string().max(100).optional().default("") }),
  preferredLanguage: z.enum(["hi","en"]),
  skills: z.array(z.object({
    skillId: z.string(),
    level: z.number().int().min(1).max(3),
    source: z.enum(["self","assessed"]).optional(),
    evidence: z.string().max(500).optional(),
  })).max(100),
}).strict();

async function validateProfile(body) {
  const parsed = profileSchema.parse(body);
  const ids = parsed.skills.map((item) => item.skillId);
  if (new Set(ids).size !== ids.length) throw Object.assign(new Error("Duplicate skill IDs"), { status: 400, codeName: "VALIDATION_ERROR" });
  const skills = await Skill.find({ skillId: { $in: ids } }).lean();
  if (skills.length !== ids.length) throw Object.assign(new Error("Unknown skill ID"), { status: 400, codeName: "VALIDATION_ERROR" });
  return parsed;
}

router.post("/transcribe", ...requireRole("jobseeker"), aiLimit, upload.single("audio"), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Audio file is required" } });
  try {
    const language = ["hi","en"].includes(req.body.language) ? req.body.language : undefined;
    const transcript = await transcribe(req.file.path, language);
    res.json({ transcript });
  } catch (error) {
    await fs.unlink(req.file.path).catch(() => {});
    if (error.message === "AI_UNAVAILABLE") return res.status(502).json({ error: { code: "AI_UNAVAILABLE", message: "Speech service is unavailable; use the manual form" } });
    res.status(502).json({ error: { code: "AI_UNAVAILABLE", message: "Could not transcribe audio" } });
  }
}));

router.post("/extract", ...requireRole("jobseeker"), aiLimit, asyncHandler(async (req, res) => {
  const transcript = typeof req.body.transcript === "string" ? req.body.transcript.trim() : "";
  if (!transcript || transcript.length > 3000) return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Transcript must be 1 to 3000 characters" } });
  const skills = await Skill.find().lean();
  try {
    const draft = await extractProfile(transcript, skills);
    const validIds = new Set(skills.map((skill) => skill.skillId));
    draft.skills = (draft.skills || []).filter((item) => validIds.has(item.skillId)).map((item) => ({
      ...item, level: Math.min(3, Math.max(1, Number(item.level) || 1)), source: "self",
    }));
    const analysis = analyzeProfileSkills(draft, skills);
    res.json({ draft, analysis, followUpQuestions: [] });
  } catch (error) {
    res.status(502).json({ error: { code: "AI_UNAVAILABLE", message: "Profile analysis is unavailable; use the manual form" } });
  }
}));

async function saveProfile(req, res, confirmed) {
  let parsed;
  try { parsed = await validateProfile(req.body); } catch (error) {
    if (error instanceof z.ZodError) return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: error.issues[0].message } });
    throw error;
  }
  const assessed = (req.user.skills || []).filter((skill) => skill.source === "assessed");
  const assessedMap = new Map(assessed.map((skill) => [skill.skillId, skill]));
  const merged = parsed.skills.map((skill) => {
    const existing = assessedMap.get(skill.skillId);
    if (existing) return { ...skill, level: Math.max(existing.level, skill.level), source: "assessed", evidence: existing.evidence || skill.evidence };
    return { ...skill, source: "self" };
  });
  for (const skill of assessed) if (!merged.some((item) => item.skillId === skill.skillId)) merged.push(skill);
  req.user.education = parsed.education;
  req.user.experienceYears = parsed.experienceYears;
  req.user.careerInterests = parsed.careerInterests;
  req.user.preferredLocation = parsed.preferredLocation;
  req.user.preferredLanguage = parsed.preferredLanguage;
  req.user.skills = merged;
  if (confirmed) req.user.profileConfirmed = true;
  await req.user.save();
  res.json({ user: req.user });
}

router.post("/confirm", ...requireRole("jobseeker"), asyncHandler(async (req, res) => saveProfile(req, res, true)));
router.get("/me", ...requireRole("jobseeker"), (req, res) => res.json(req.user));
router.put("/", ...requireRole("jobseeker"), asyncHandler(async (req, res) => saveProfile(req, res, req.user.profileConfirmed)));

export default router;
