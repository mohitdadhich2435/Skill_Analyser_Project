import mongoose from 'mongoose';
const { Schema, model } = mongoose;

const SkillSchema = new Schema({
  skillId: { type: String, required: true, unique: true, index: true }, // e.g. "solar_panel_install"
  name: { en: { type: String, required: true }, hi: String },
  category: { type: String, enum: ['electrical', 'solar', 'ev', 'safety', 'general'], required: true },
  description: { en: String, hi: String },
  // Hindi/English phrases that help the LLM map user speech to this skill
  keywords: [String],
  levelDefinitions: {
    basic: String,       // level 1
    working: String,     // level 2
    proficient: String,  // level 3
  },
});

export default model('Skill', SkillSchema);