const mongoose = require("mongoose");

const auditLogSchema = new mongoose.Schema(
  {
    actor: {
      adminId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "AdminUser",
        default: null
      },
      name: {
        type: String,
        default: "System"
      },
      username: {
        type: String,
        default: "system"
      },
      role: {
        type: String,
        default: "system"
      }
    },
    action: {
      type: String,
      required: true,
      trim: true
    },
    targetType: {
      type: String,
      required: true,
      trim: true
    },
    targetId: {
      type: String,
      default: ""
    },
    summary: {
      type: String,
      required: true,
      trim: true
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    ipAddress: {
      type: String,
      default: ""
    },
    userAgent: {
      type: String,
      default: ""
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("AuditLog", auditLogSchema);
