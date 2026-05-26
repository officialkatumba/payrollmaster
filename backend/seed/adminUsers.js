require("dotenv").config();

const dns = require("dns");

dns.setDefaultResultOrder("ipv4first");

if (process.env.DNS_SERVERS) {
  dns.setServers(process.env.DNS_SERVERS.split(",").map((server) => server.trim()).filter(Boolean));
} else {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
}

process.env.MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

const mongoose = require("mongoose");

const connectDb = require("../config/db");
const AdminUser = require("../models/AdminUser");
const AuditLog = require("../models/AuditLog");

const seedAdmins = [
  {
    name: "KATUMBAPAY Super Admin",
    username: "superadmin",
    email: "superadmin@katumbapay.local",
    password: process.env.SEED_SUPER_ADMIN_PASSWORD || "ChangeMe-Super-2026",
    role: "super_admin"
  },
  {
    name: "KATUMBAPAY Manager",
    username: "manager",
    email: "manager@katumbapay.local",
    password: process.env.SEED_MANAGER_PASSWORD || "ChangeMe-Manager-2026",
    role: "manager"
  },
  {
    name: "KATUMBAPAY Viewer",
    username: "viewer",
    email: "viewer@katumbapay.local",
    password: process.env.SEED_VIEWER_PASSWORD || "ChangeMe-Viewer-2026",
    role: "viewer"
  }
];

async function upsertAdmin(admin) {
  const passwordHash = await AdminUser.hashPassword(admin.password);
  const user = await AdminUser.findOneAndUpdate(
    { email: admin.email },
    {
      name: admin.name,
      username: admin.username,
      email: admin.email,
      passwordHash,
      role: admin.role,
      isActive: true
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  return user;
}

async function seed() {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI or MONGODB_URI is required before seeding admin users.");
  }

  await connectDb();
  const users = [];

  for (const admin of seedAdmins) {
    const user = await upsertAdmin(admin);
    users.push({ ...admin, id: user._id });
  }

  await AuditLog.create({
    actor: {
      name: "Seed Script",
      username: "seed",
      role: "system"
    },
    action: "admin.seed",
    targetType: "AdminUser",
    summary: "Seeded default role-based admin users.",
    metadata: {
      users: users.map((user) => ({ username: user.username, email: user.email, role: user.role }))
    }
  });

  console.log("Seeded KATUMBAPAY admin users:");
  users.forEach((user) => {
    console.log(`- ${user.role}: ${user.username} / ${user.email} / ${user.password}`);
  });
  console.log("Change these passwords after first login or set SEED_* passwords in .env before running this in production.");
}

seed()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.connection.close();
  });
