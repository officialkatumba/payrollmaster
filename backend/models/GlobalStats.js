const mongoose = require("mongoose");

const globalStatsSchema = new mongoose.Schema(
  {
    singletonKey: {
      type: String,
      default: "platform",
      unique: true,
      index: true
    },
    totalCompaniesServed: {
      type: Number,
      default: 10000,
      min: 0
    },
    totalPayslipsProcessed: {
      type: Number,
      default: 5000,
      min: 0
    },
    totalSessionSeconds: {
      type: Number,
      default: 0,
      min: 0
    },
    uniqueSessionCount: {
      type: Number,
      default: 0,
      min: 0
    },
    activeSessions: {
      type: Map,
      of: Date,
      default: {}
    }
  },
  { timestamps: true }
);

globalStatsSchema.statics.getSingleton = function getSingleton() {
  return this.findOneAndUpdate(
    { singletonKey: "platform" },
    {
      $setOnInsert: {
        totalCompaniesServed: 10000,
        totalPayslipsProcessed: 5000,
        totalSessionSeconds: 0,
        uniqueSessionCount: 0,
        activeSessions: {}
      }
    },
    { new: true, upsert: true }
  );
};

module.exports = mongoose.model("GlobalStats", globalStatsSchema);
