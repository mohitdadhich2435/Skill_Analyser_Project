import { Router } from "express";
import Skill from "../models/skill.js";
import { asyncHandler } from "../middleware/errors.js";

const router = Router();

router.get("/", asyncHandler(async (req, res) => {
  const lang = ["hi", "en"].includes(req.query.lang) ? req.query.lang : "en";
  const filter = req.query.category ? { category: req.query.category } : {};
  const skills = await Skill.find(filter).lean();
  res.json({ items: skills.map((skill) => ({
    ...skill,
    name: skill.name?.[lang] || skill.name?.en || skill.skillId,
  })), page: 1, limit: 20, total: skills.length });
}));

export default router;
