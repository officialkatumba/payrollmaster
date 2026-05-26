function ensureAdmin(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated() && req.user) {
    next();
    return;
  }

  res.redirect("/admin/login");
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.isAuthenticated || !req.isAuthenticated() || !req.user) {
      res.redirect("/admin/login");
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: "You do not have permission to perform this action." });
      return;
    }

    next();
  };
}

module.exports = { ensureAdmin, requireRole };
