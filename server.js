require("dotenv").config();

const dns = require("dns");

dns.setDefaultResultOrder("ipv4first");

if (process.env.DNS_SERVERS) {
  dns.setServers(process.env.DNS_SERVERS.split(",").map((server) => server.trim()).filter(Boolean));
} else {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
}

process.env.MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

const path = require("path");
const express = require("express");
const session = require("express-session");
const MongoStore = require("connect-mongo");
const multer = require("multer");
const passport = require("passport");

const connectDb = require("./backend/config/db");
const configurePassport = require("./backend/config/passport");
const { ensureAdmin, requireRole } = require("./backend/middleware/auth");
const adminController = require("./backend/controllers/adminController");
const adController = require("./backend/controllers/adController");
const payrollController = require("./backend/controllers/payrollController");
const GlobalStats = require("./backend/models/GlobalStats");

const requiredEnv = ["PORT", "MONGO_URI", "SESSION_SECRET"];
const missingEnv = requiredEnv.filter((key) => !process.env[key]);

if (missingEnv.length) {
  throw new Error(`Missing required environment variables: ${missingEnv.join(", ")}`);
}

const app = express();
configurePassport(passport);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/csv"
    ];

    if (allowed.includes(file.mimetype) || /\.(xlsx|csv)$/i.test(file.originalname)) {
      cb(null, true);
      return;
    }

    cb(new Error("Only XLSX or CSV payroll files are accepted."));
  }
});

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "frontend", "views"));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use("/public", express.static(path.join(__dirname, "frontend", "public")));
app.use("/downloads", express.static(path.join(__dirname, "storage", "downloads")));
app.use(
  session({
    name: "katumbapay.sid",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({ mongoUrl: process.env.MONGO_URI, collectionName: "adminSessions" }),
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 8
    }
  })
);
app.use(passport.initialize());
app.use(passport.session());

app.get("/", async (_req, res, next) => {
  try {
    const stats = await GlobalStats.getSingleton();
    res.render("index", { stats });
  } catch (error) {
    next(error);
  }
});
app.get("/about", (_req, res) => {
  res.render("about");
});

app.get("/admin/login", adminController.showLogin);
app.post("/admin/login", adminController.login(passport));
app.post("/admin/logout", ensureAdmin, adminController.logout);
app.get("/admin/dashboard", ensureAdmin, adminController.dashboard);
app.post("/admin/stats", requireRole("super_admin", "manager"), adminController.updateStats);
app.post("/admin/campaigns", requireRole("super_admin", "manager"), adminController.createCampaign);
app.post("/admin/payroll/:id/delete", requireRole("super_admin"), adminController.deleteProcessedPayroll);

app.post("/payroll/process", upload.single("payrollFile"), payrollController.processPayroll);
app.get("/payroll/workspace/:id", payrollController.resultsWorkspace);
app.get("/payroll/results/:id", payrollController.paginatedResults);
app.get("/payroll/payslip/:id/:employeeIndex", payrollController.downloadPayslip);
app.get("/payroll/schedule/:id", payrollController.downloadPayrollSchedule);
app.get("/payroll/template", payrollController.downloadTemplate);

app.get("/api/ads/next", adController.nextAd);
app.post("/api/ads/track/:type", adController.track);
app.post("/api/session/heartbeat", adController.heartbeat);
app.get("/advertiser/stats/:id", adController.publicStats);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({
    error: err.message || "Unexpected server error."
  });
});

connectDb().then(() => {
  app.listen(process.env.PORT, () => {
    console.log(`KATUMBAPAY V2 running on http://localhost:${process.env.PORT}`);
  });
});
