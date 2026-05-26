const AdCampaign = require("../models/AdCampaign");
const GlobalStats = require("../models/GlobalStats");

function activeAdvertQuery(placement) {
  const now = new Date();

  return {
    placement,
    isActive: true,
    $and: [
      { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
      { $or: [{ endsAt: null }, { endsAt: { $gte: now } }] }
    ]
  };
}

function publicAdPayload(ad) {
  if (!ad) return null;

  return {
    _id: ad._id,
    clientName: ad.clientName,
    placement: ad.placement,
    mediaType: ad.mediaType,
    title: ad.title || ad.clientName,
    body: ad.body || "",
    videoUrl: ad.videoUrl || "",
    targetUrl: ad.targetUrl || "",
    duration: ad.duration,
    startsAt: ad.startsAt,
    endsAt: ad.endsAt
  };
}

async function nextAd(_req, res, next) {
  try {
    const [firstSponsor, secondSponsor] = await Promise.all([
      AdCampaign.findOne(activeAdvertQuery("lock_message_1")).sort({ updatedAt: -1 }).lean(),
      AdCampaign.findOne(activeAdvertQuery("lock_message_2")).sort({ updatedAt: -1 }).lean()
    ]);

    res.json({
      duration: 60,
      sponsors: [
        publicAdPayload(firstSponsor) || {
          _id: null,
          clientName: "KATUMBAPAY",
          placement: "lock_message_1",
          mediaType: "text",
          title: "Sponsored Message 1",
          body: "Add your first 30-second sponsor video from the admin dashboard.",
          videoUrl: "",
          targetUrl: "",
          duration: 30
        },
        publicAdPayload(secondSponsor) || {
          _id: null,
          clientName: "KATUMBAPAY",
          placement: "lock_message_2",
          mediaType: "text",
          title: "Sponsored Message 2",
          body: "Add your second 30-second sponsor video from the admin dashboard.",
          videoUrl: "",
          targetUrl: "",
          duration: 30
        }
      ]
    });
  } catch (error) {
    next(error);
  }
}

async function track(req, res, next) {
  try {
    const { type } = req.params;
    const { campaignId } = req.body;

    if (!campaignId || !["impression", "complete", "click"].includes(type)) {
      res.status(400).json({ error: "Invalid ad tracking payload." });
      return;
    }

    const increment = {
      impression: { totalImpressions: 1 },
      complete: { completedViews: 1 },
      click: { totalClicks: 1 }
    }[type];
    await AdCampaign.findByIdAndUpdate(campaignId, { $inc: increment });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}

async function publicStats(req, res, next) {
  try {
    const campaign = await AdCampaign.findById(req.params.id);

    if (!campaign) {
      res.status(404).render("advertiser/stats", { campaign: null });
      return;
    }

    res.render("advertiser/stats", { campaign });
  } catch (error) {
    next(error);
  }
}

async function heartbeat(req, res, next) {
  try {
    const stats = await GlobalStats.getSingleton();
    const sessionKey = Buffer.from(req.sessionID || "anonymous").toString("hex");
    const activeSessions = stats.activeSessions || new Map();
    const cutoff = Date.now() - 30000;
    const isNewSession = !activeSessions.has(sessionKey);

    for (const [key, lastSeen] of activeSessions.entries()) {
      if (new Date(lastSeen).getTime() < cutoff) {
        activeSessions.delete(key);
      }
    }

    activeSessions.set(sessionKey, new Date());
    stats.activeSessions = activeSessions;
    stats.totalSessionSeconds += 10;

    if (isNewSession) {
      stats.uniqueSessionCount += 1;
    }

    await stats.save();
    res.json({ ok: true, activeSessions: activeSessions.size });
  } catch (error) {
    next(error);
  }
}

module.exports = { heartbeat, nextAd, track, publicStats };
