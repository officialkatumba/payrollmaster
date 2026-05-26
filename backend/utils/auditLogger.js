const AuditLog = require("../models/AuditLog");

function actorFromRequest(req) {
  const user = req.user;

  if (!user) {
    return {
      adminId: null,
      name: "System",
      username: "system",
      role: "system"
    };
  }

  return {
    adminId: user._id,
    name: user.name,
    username: user.username,
    role: user.role
  };
}

async function recordAudit(req, { action, targetType, targetId = "", summary, metadata = {} }) {
  await AuditLog.create({
    actor: actorFromRequest(req),
    action,
    targetType,
    targetId: String(targetId || ""),
    summary,
    metadata,
    ipAddress: req.ip || "",
    userAgent: req.get("user-agent") || ""
  });
}

module.exports = { recordAudit };
