const AdCampaign = require("../models/AdCampaign");
const AuditLog = require("../models/AuditLog");
const GlobalStats = require("../models/GlobalStats");
const ProcessedPayroll = require("../models/ProcessedPayroll");
const { recordAudit } = require("../utils/auditLogger");

function showLogin(req, res) {
  if (req.isAuthenticated && req.isAuthenticated()) {
    res.redirect("/admin/dashboard");
    return;
  }

  res.render("admin/login", { error: null, notice: req.query.notice || "" });
}

function login(passport) {
  return (req, res, next) => {
    passport.authenticate("local", async (error, user, info) => {
      if (error) {
        next(error);
        return;
      }

      if (!user) {
        res.status(401).render("admin/login", { error: info?.message || "Invalid administrator credentials." });
        return;
      }

      req.logIn(user, async (loginError) => {
        if (loginError) {
          next(loginError);
          return;
        }

        try {
          user.lastLoginAt = new Date();
          await user.save();
          await recordAudit(req, {
            action: "admin.login",
            targetType: "AdminUser",
            targetId: user._id,
            summary: `${user.name} signed in.`
          });
          res.redirect("/admin/dashboard?notice=login");
        } catch (auditError) {
          next(auditError);
        }
      });
    })(req, res, next);
  };
}

function logout(req, res, next) {
  const user = req.user;

  const writeLogoutAudit = user
    ? recordAudit(req, {
        action: "admin.logout",
        targetType: "AdminUser",
        targetId: user._id,
        summary: `${user.name} signed out.`
      })
    : Promise.resolve();

  req.logout(async (logoutError) => {
    if (logoutError) {
      next(logoutError);
      return;
    }

    try {
      await writeLogoutAudit;
    } catch (auditError) {
      next(auditError);
      return;
    }

    req.session.destroy((sessionError) => {
      if (sessionError) {
        next(sessionError);
        return;
      }

      res.redirect("/admin/login?notice=logout");
    });
  });
}

async function dashboard(req, res, next) {
  try {
    const [stats, campaigns, processedRuns, processedRunCount, auditLogs] = await Promise.all([
      GlobalStats.getSingleton(),
      AdCampaign.find().sort({ createdAt: -1 }),
      ProcessedPayroll.find().sort({ createdAt: -1 }).limit(50).lean(),
      ProcessedPayroll.countDocuments(),
      AuditLog.find().sort({ createdAt: -1 }).limit(20).lean()
    ]);

    const activeCutoff = Date.now() - 30000;
    const activeSessions = [...(stats.activeSessions || new Map()).values()].filter((date) => {
      return new Date(date).getTime() >= activeCutoff;
    }).length;
    const averageStayMinutes = stats.uniqueSessionCount
      ? (stats.totalSessionSeconds / stats.uniqueSessionCount / 60).toFixed(1)
      : "0.0";
    const activeCampaignCount = campaigns.filter((campaign) => campaign.isActive !== false).length;
    const sponsorStarts = campaigns.reduce((sum, campaign) => sum + Number(campaign.totalImpressions || 0), 0);
    const sponsorCompletes = campaigns.reduce((sum, campaign) => sum + Number(campaign.completedViews || 0), 0);
    const adClicks = campaigns.reduce((sum, campaign) => sum + Number(campaign.totalClicks || 0), 0);
    const placementLabels = {
      lock_message_1: "Lock Screen Video 1",
      lock_message_2: "Lock Screen Video 2",
      result_left_banner: "Result Page Left Banner",
      result_right_banner: "Result Page Right Banner"
    };

    res.render("admin/dashboard", {
      activeSessions,
      activeCampaignCount,
      adminUser: req.user,
      adClicks,
      auditLogs,
      averageStayMinutes,
      campaigns,
      placementLabels,
      processedRunCount,
      processedRuns,
      sponsorCompletes,
      sponsorStarts,
      stats,
      notice: req.query.notice || ""
    });
  } catch (error) {
    next(error);
  }
}

async function updateStats(req, res, next) {
  try {
    const totalCompaniesServed = Number(req.body.totalCompaniesServed);
    const totalPayslipsProcessed = Number(req.body.totalPayslipsProcessed);

    if (!Number.isFinite(totalCompaniesServed) || !Number.isFinite(totalPayslipsProcessed)) {
      res.status(400).json({ error: "Statistics must be valid numbers." });
      return;
    }

    const previous = await GlobalStats.getSingleton();
    await GlobalStats.findOneAndUpdate(
      { singletonKey: "platform" },
      {
        totalCompaniesServed: Math.max(0, totalCompaniesServed),
        totalPayslipsProcessed: Math.max(0, totalPayslipsProcessed)
      },
      { upsert: true }
    );

    await recordAudit(req, {
      action: "stats.update",
      targetType: "GlobalStats",
      targetId: "platform",
      summary: "Updated public platform proof counters.",
      metadata: {
        before: {
          totalCompaniesServed: previous.totalCompaniesServed,
          totalPayslipsProcessed: previous.totalPayslipsProcessed
        },
        after: {
          totalCompaniesServed: Math.max(0, totalCompaniesServed),
          totalPayslipsProcessed: Math.max(0, totalPayslipsProcessed)
        }
      }
    });
    res.redirect("/admin/dashboard?notice=stats-updated");
  } catch (error) {
    next(error);
  }
}

async function createCampaign(req, res, next) {
  try {
    const duration = Number(req.body.duration);
    const placement = req.body.placement || "lock_message_1";
    const mediaType = req.body.mediaType || "video";
    const isActive = req.body.isActive === "on";
    const startsAt = req.body.startsAt ? new Date(req.body.startsAt) : null;
    const endsAt = req.body.endsAt ? new Date(req.body.endsAt) : null;

    if (!req.body.clientName || duration < 30 || duration > 60) {
      res.status(400).json({ error: "Provide client name and a duration from 30 to 60 seconds." });
      return;
    }

    if ((startsAt && Number.isNaN(startsAt.getTime())) || (endsAt && Number.isNaN(endsAt.getTime())) || (startsAt && endsAt && endsAt <= startsAt)) {
      res.status(400).json({ error: "Provide valid campaign start and end dates." });
      return;
    }

    if (isActive) {
      await AdCampaign.updateMany({ placement, isActive: true }, { isActive: false });
    }

    const campaign = await AdCampaign.create({
      clientName: req.body.clientName,
      placement,
      mediaType,
      title: req.body.title,
      body: req.body.body,
      videoUrl: req.body.videoUrl,
      targetUrl: req.body.targetUrl,
      duration,
      isActive,
      startsAt,
      endsAt
    });

    await recordAudit(req, {
      action: "campaign.create",
      targetType: "AdCampaign",
      targetId: campaign._id,
      summary: `Created ${placement.replaceAll("_", " ")} advert for ${campaign.clientName}.`,
      metadata: { duration: campaign.duration, placement, mediaType, videoUrl: campaign.videoUrl, startsAt, endsAt }
    });
    res.redirect("/admin/dashboard?notice=campaign-created");
  } catch (error) {
    next(error);
  }
}

async function deleteProcessedPayroll(req, res, next) {
  try {
    const payroll = await ProcessedPayroll.findById(req.params.id).lean();
    await ProcessedPayroll.findByIdAndDelete(req.params.id);
    await recordAudit(req, {
      action: "payroll.delete",
      targetType: "ProcessedPayroll",
      targetId: req.params.id,
      summary: `Deleted stored payroll run for ${payroll?.companyName || "unknown company"}.`,
      metadata: {
        companyName: payroll?.companyName,
        totalEmployees: payroll?.totalEmployees
      }
    });
    res.redirect("/admin/dashboard?notice=payroll-cleared");
  } catch (error) {
    next(error);
  }
}

module.exports = {
  showLogin,
  login,
  logout,
  dashboard,
  updateStats,
  createCampaign,
  deleteProcessedPayroll
};
