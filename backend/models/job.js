const { Schema, model } = require('mongoose');

const RequiredSkillSchema = new Schema({
  skillId: { type: String, required: true },          // must exist in Skills collection
  requiredLevel: { type: Number, min: 1, max: 3, required: true },
  weight: { type: Number, min: 1, max: 5, default: 3 }, // importance of this skill for the job
  mandatory: { type: Boolean, default: false },
}, { _id: false });

const JobSchema = new Schema({
  title: { type: String, required: true },
  description: String,
  industry: { type: String, enum: ['solar', 'ev', 'electrical', 'renewable', 'other'], required: true },
  minEducation: { type: String, enum: ['none', 'class10', 'class12', 'iti', 'diploma', 'graduate'], default: 'none' },
  acceptedTrades: [String],                 // e.g. ["Electrical", "Electronics"]; empty = any trade
  minExperienceYears: { type: Number, default: 0 },
  requiredSkills: [RequiredSkillSchema],
  location: { city: String, state: String },
  employer: { name: String, contact: String },
  source: { type: String, enum: ['curated', 'employer'], default: 'curated' }, // curated = seeded/verified by you

  // Vacancy fields (used when an employer posts a job)
  postedBy: { type: Schema.Types.ObjectId, ref: 'User', index: true }, // employer; empty for curated jobs
  status: { type: String, enum: ['draft', 'open', 'closed'], default: 'open', index: true },
  openings: { type: Number, default: 1 },
  applicationDeadline: Date,
  salaryRange: { min: Number, max: Number },
}, { timestamps: true });

module.exports = model('Job', JobSchema);