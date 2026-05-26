const mongoose = require("mongoose");

const AD_PLACEMENTS = ["lock_message_1", "lock_message_2", "result_left_banner", "result_right_banner"];
const AD_MEDIA_TYPES = ["video", "image", "text"];

const adCampaignSchema = new mongoose.Schema(
  {
    clientName: {
      type: String,
      required: true,
      trim: true
    },
    placement: {
      type: String,
      enum: AD_PLACEMENTS,
      default: "lock_message_1",
      index: true
    },
    mediaType: {
      type: String,
      enum: AD_MEDIA_TYPES,
      default: "video"
    },
    title: {
      type: String,
      default: "",
      trim: true
    },
    body: {
      type: String,
      default: "",
      trim: true
    },
    videoUrl: {
      type: String,
      default: "",
      trim: true
    },
    targetUrl: {
      type: String,
      default: "",
      trim: true
    },
    duration: {
      type: Number,
      min: 30,
      max: 60,
      required: true
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true
    },
    startsAt: {
      type: Date,
      default: null
    },
    endsAt: {
      type: Date,
      default: null
    },
    totalImpressions: {
      type: Number,
      default: 0,
      min: 0
    },
    totalClicks: {
      type: Number,
      default: 0,
      min: 0
    },
    completedViews: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("AdCampaign", adCampaignSchema);
module.exports.AD_PLACEMENTS = AD_PLACEMENTS;
module.exports.AD_MEDIA_TYPES = AD_MEDIA_TYPES;
