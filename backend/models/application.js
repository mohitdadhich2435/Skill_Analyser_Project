const { Schema, model } = require('mongoose');

const STATUSES = ['applied', 'shortlisted', 'interview', 'rejected', 'hired', 'withdrawn'];

const ApplicationSchema = new Schema({
  jobId: { type: Schema.Types.ObjectId, ref: 'Job', required: true, index: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  employerId: { type: Schema.Types.ObjectId, ref: 'User', index: true }, // copied from job.postedBy for fast employer queries

  status: { type: String, enum: STATUSES, default: 'applied', index: true },
  coverNote: { type: String, maxlength: 500 },

  // Score at the moment of applying. The profile can change later, so keep a snapshot.
  matchSnapshot: {
    matchScore: Number,
    eligible: Boolean,
    factors: Schema.Types.Mixed,
    missingMandatory: [String],
    unverifiedMandatory: [String],
  },

  statusHistory: [{
    status: String,
    at: { type: Date, default: Date.now },
    by: { type: Schema.Types.ObjectId, ref: 'User' },
  }],
}, { timestamps: true });

// One application per user per job
ApplicationSchema.index({ jobId: 1, userId: 1 }, { unique: true });

module.exports = model('Application', ApplicationSchema);
module.exports.STATUSES = STATUSES;