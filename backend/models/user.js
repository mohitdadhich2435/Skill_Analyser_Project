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
    individualProfile: {
      location: { type: String, trim: true, maxlength: 120 },
      preferredLanguages: [{ type: String, trim: true, maxlength: 40 }],
      skills: [UserSkillSchema],
      experienceYears: { type: Number, default: 0 },
      careerInterests: [{ type: String, trim: true, maxlength: 100 }],
    },
    status: { type: String, enum: ["active", "disabled"], default: "active" },
  },
  { timestamps: true, strict: "throw" },
);

export default mongoose.model("User", userSchema);
