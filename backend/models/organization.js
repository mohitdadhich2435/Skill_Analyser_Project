import mongoose from "mongoose";

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    type: {
      type: String,
      enum: ["employer", "training_provider"],
      required: true,
    },
    status: { type: String, enum: ["active", "disabled"], default: "active" },
  },
  { timestamps: true, strict: "throw" },
);

export default mongoose.model("Organization", organizationSchema);
