import mongoose from "mongoose";

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  jobId: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true, index: true },
  language: { type: String, enum: ["hi", "en"], required: true },
  inputHash: { type: String, required: true },
  explanation: { type: mongoose.Schema.Types.Mixed, required: true },
}, { timestamps: true });

schema.index({ userId: 1, jobId: 1, language: 1, inputHash: 1 }, { unique: true });
export default mongoose.model("GapAnalysis", schema);
