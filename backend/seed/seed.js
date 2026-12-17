import "dotenv/config.js";
import mongoose from "mongoose";
import Skill from "../models/skill.js";
import Job from "../models/job.js";
import { skills, jobs } from "./data.js";
import { DB_Name } from "../utils/constants.js";

// Draft skills and levels must be verified against NCS and the Skill Council for Green Jobs / NSQF.
await mongoose.connect(`${process.env.MONGODB_URI}/${DB_Name}`);
await Skill.deleteMany({});
await Job.deleteMany({ source: "curated" });
await Skill.insertMany(skills);
await Job.insertMany(jobs);
console.log(`Seeded ${skills.length} skills and ${jobs.length} jobs`);
await mongoose.disconnect();
