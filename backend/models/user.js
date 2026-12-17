import mongoose, {Schema} from "mongoose";

const UserSkillSchema = new Schema({
  skillId: { type: String, required: true },
  level: { type: Number, min: 1, max: 3, required: true },
  source: { type: String, enum: ['self', 'assessed'], default: 'self' }, // self-reported vs proven by assessment
  evidence: String, // what the user said (useful for the confirmation screen)
}, { _id: false });

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["jobseeker", "employer", "admin"], default: "jobseeker" },
    education: {
      level: { type: String, enum: ["none", "class10", "class12", "iti", "diploma", "graduate"], default: "none" },
      trade: { type: String, trim: true, maxlength: 100, default: "" },
    },
    experienceYears: { type: Number, min: 0, max: 60, default: 0 },
    careerInterests: [{ type: String, enum: ["solar", "ev", "electrical", "renewable", "other"], default: "other" }],
    preferredLocation: { city: { type: String, trim: true, maxlength: 100, default: "" }, state: { type: String, trim: true, maxlength: 100, default: "" } },
    preferredLanguage: { type: String, enum: ["hi", "en"], default: "hi" },
    profileConfirmed: { type: Boolean, default: false },
    skills: [UserSkillSchema],
    status: { type: String, enum: ["active", "disabled"], default: "active" },
  },
  { timestamps: true, strict: "throw" },
);

export default mongoose.model("User", userSchema);
