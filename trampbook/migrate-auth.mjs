/**
 * Migration script: Create auth tables and set up admin account
 * Run once: node migrate-auth.mjs
 */

import { config } from "dotenv";
import mysql from "mysql2/promise";
import bcrypt from "bcryptjs";
import crypto from "crypto";

config();

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL not set");
  process.exit(1);
}

async function migrate() {
  const conn = await mysql.createConnection(DATABASE_URL);
  console.log("Connected to database");

  // 1. Create auth_credentials table
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS auth_credentials (
      id INT AUTO_INCREMENT PRIMARY KEY,
      userId INT NOT NULL,
      email VARCHAR(320) NOT NULL UNIQUE,
      passwordHash VARCHAR(128) NOT NULL,
      emailVerified BOOLEAN NOT NULL DEFAULT FALSE,
      verificationToken VARCHAR(128),
      resetToken VARCHAR(128),
      resetTokenExpiry TIMESTAMP NULL,
      failedAttempts INT NOT NULL DEFAULT 0,
      lockedUntil TIMESTAMP NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_auth_userId (userId),
      INDEX idx_auth_resetToken (resetToken),
      INDEX idx_auth_verificationToken (verificationToken)
    )
  `);
  console.log("✓ auth_credentials table created");

  // 2. Create invite_codes table
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS invite_codes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(64) NOT NULL UNIQUE,
      createdBy INT NOT NULL,
      usedBy INT,
      maxUses INT NOT NULL DEFAULT 1,
      useCount INT NOT NULL DEFAULT 0,
      role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
      expiresAt TIMESTAMP NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_invite_code (code)
    )
  `);
  console.log("✓ invite_codes table created");

  // 3. Create refresh_tokens table
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id INT AUTO_INCREMENT PRIMARY KEY,
      userId INT NOT NULL,
      tokenHash VARCHAR(128) NOT NULL UNIQUE,
      deviceInfo VARCHAR(255),
      expiresAt TIMESTAMP NOT NULL,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_refresh_userId (userId)
    )
  `);
  console.log("✓ refresh_tokens table created");

  // 4. Ensure users table has role column (should already exist from schema)
  try {
    await conn.execute(`ALTER TABLE users ADD COLUMN role ENUM('user', 'admin') NOT NULL DEFAULT 'user'`);
    console.log("✓ Added role column to users table");
  } catch (e) {
    if (e.code === 'ER_DUP_FIELDNAME') {
      console.log("✓ role column already exists in users table");
    } else {
      console.log("  (role column check):", e.message);
    }
  }

  // 5. Check if admin account already exists
  const [existingAdmin] = await conn.execute(
    "SELECT id, email, openId FROM users WHERE email = ?",
    ["eli01gq@gmail.com"]
  );

  let adminUserId;
  let adminOpenId;

  if (existingAdmin.length > 0) {
    adminUserId = existingAdmin[0].id;
    adminOpenId = existingAdmin[0].openId;
    // Update role to admin
    await conn.execute("UPDATE users SET role = 'admin' WHERE id = ?", [adminUserId]);
    console.log(`✓ Existing user (id=${adminUserId}) promoted to admin`);
  } else {
    // Create admin user
    adminOpenId = `local_${crypto.randomBytes(16).toString("hex")}`;
    await conn.execute(
      "INSERT INTO users (openId, name, email, loginMethod, role, lastSignedIn) VALUES (?, ?, ?, ?, ?, NOW())",
      [adminOpenId, "Elijah Smith", "eli01gq@gmail.com", "email", "admin"]
    );
    const [newUser] = await conn.execute("SELECT id FROM users WHERE openId = ?", [adminOpenId]);
    adminUserId = newUser[0].id;
    console.log(`✓ Admin user created (id=${adminUserId})`);
  }

  // 6. Create auth credentials for admin (password: Tramp2024!)
  const [existingCreds] = await conn.execute(
    "SELECT id FROM auth_credentials WHERE userId = ?",
    [adminUserId]
  );

  if (existingCreds.length === 0) {
    const passwordHash = await bcrypt.hash("Tramp2024!", 12);
    await conn.execute(
      "INSERT INTO auth_credentials (userId, email, passwordHash, emailVerified) VALUES (?, ?, ?, TRUE)",
      [adminUserId, "eli01gq@gmail.com", passwordHash]
    );
    console.log("✓ Admin credentials created (email: eli01gq@gmail.com, password: Tramp2024!)");
  } else {
    console.log("✓ Admin credentials already exist");
  }

  // 7. Create a few invite codes for the admin to share
  const codes = ["IBEW-TRAMP1", "IBEW-BROTH1", "IBEW-LINMN1"];
  for (const code of codes) {
    try {
      await conn.execute(
        "INSERT INTO invite_codes (code, createdBy, maxUses, role) VALUES (?, ?, ?, ?)",
        [code, adminUserId, 10, "user"]
      );
      console.log(`✓ Invite code created: ${code}`);
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') {
        console.log(`  Invite code ${code} already exists`);
      }
    }
  }

  console.log("\n=== Migration Complete ===");
  console.log(`\nAdmin Login:`);
  console.log(`  Email: eli01gq@gmail.com`);
  console.log(`  Password: Tramp2024!`);
  console.log(`  (CHANGE THIS PASSWORD IMMEDIATELY after first login)`);
  console.log(`\nInvite Codes (10 uses each):`);
  console.log(`  IBEW-TRAMP1`);
  console.log(`  IBEW-BROTH1`);
  console.log(`  IBEW-LINMN1`);

  await conn.end();
}

migrate().catch(err => {
  console.error("Migration failed:", err);
  process.exit(1);
});
