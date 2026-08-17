import mysql from 'mysql2/promise';

const conn = await mysql.createConnection({
  host: 'gateway02.us-east-1.prod.aws.tidbcloud.com',
  port: 4000,
  user: 'GNPNinTTygJvKxr.root',
  password: 'mOXbIIs71H37BpV6CaM4',
  database: 'GExzsVYeBisiYuLGNRcCGU',
  ssl: { rejectUnauthorized: true }
});

// Check existing tables
const [tables] = await conn.query("SHOW TABLES");
const existingTables = tables.map(t => Object.values(t)[0]);
console.log("Existing tables:", existingTables);

// Run each statement individually, skip if already exists
const statements = [
  // New tables
  `CREATE TABLE IF NOT EXISTS \`loi_requests\` (
    \`id\` int AUTO_INCREMENT NOT NULL,
    \`userId\` int NOT NULL,
    \`targetLocalNumber\` int NOT NULL,
    \`homeLocalNumber\` int NOT NULL,
    \`status\` varchar(32) NOT NULL DEFAULT 'pending',
    \`method\` varchar(32) NOT NULL DEFAULT 'email',
    \`selfCarried\` int NOT NULL DEFAULT 0,
    \`loiFileUrl\` text,
    \`loiFileKey\` text,
    \`expirationDate\` varchar(32),
    \`emailSentTo\` varchar(320),
    \`notes\` text,
    \`createdAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    \`updatedAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY(\`id\`)
  )`,
  `CREATE TABLE IF NOT EXISTS \`sign_book_submissions\` (
    \`id\` int AUTO_INCREMENT NOT NULL,
    \`userId\` int NOT NULL,
    \`localNumber\` int NOT NULL,
    \`bookType\` varchar(16) NOT NULL DEFAULT 'book2',
    \`method\` varchar(32) NOT NULL DEFAULT 'email',
    \`status\` varchar(32) NOT NULL DEFAULT 'pending',
    \`submittedData\` text,
    \`credentialIds\` text,
    \`loiRequestId\` int,
    \`emailSentTo\` varchar(320),
    \`formUrl\` text,
    \`notes\` text,
    \`createdAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    \`updatedAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY(\`id\`)
  )`,
  // Add credentialNumber to user_credentials
  `ALTER TABLE \`user_credentials\` ADD COLUMN IF NOT EXISTS \`credentialNumber\` varchar(128)`,
  // Add new columns to user_profiles
  `ALTER TABLE \`user_profiles\` ADD COLUMN IF NOT EXISTS \`osha20\` boolean DEFAULT false`,
  `ALTER TABLE \`user_profiles\` ADD COLUMN IF NOT EXISTS \`craneCert\` boolean DEFAULT false`,
  `ALTER TABLE \`user_profiles\` ADD COLUMN IF NOT EXISTS \`dateOfBirth\` varchar(16)`,
  `ALTER TABLE \`user_profiles\` ADD COLUMN IF NOT EXISTS \`journeymanTicketDate\` varchar(32)`,
  `ALTER TABLE \`user_profiles\` ADD COLUMN IF NOT EXISTS \`ssnLast4\` varchar(4)`,
  `ALTER TABLE \`user_profiles\` ADD COLUMN IF NOT EXISTS \`lastEmployer\` varchar(256)`,
  `ALTER TABLE \`user_profiles\` ADD COLUMN IF NOT EXISTS \`cdlClass\` varchar(8)`,
  `ALTER TABLE \`user_profiles\` ADD COLUMN IF NOT EXISTS \`dotMedicalCard\` boolean DEFAULT false`,
  `ALTER TABLE \`user_profiles\` ADD COLUMN IF NOT EXISTS \`dotMedicalExpiration\` varchar(32)`,
];

for (const sql of statements) {
  try {
    await conn.query(sql);
    console.log("✓", sql.substring(0, 60) + "...");
  } catch (e) {
    console.log("⚠", e.message.substring(0, 100));
  }
}

// Also mark migration as applied in drizzle journal table
try {
  await conn.query(`CREATE TABLE IF NOT EXISTS \`__drizzle_migrations\` (
    \`id\` int AUTO_INCREMENT PRIMARY KEY,
    \`hash\` text NOT NULL,
    \`created_at\` bigint
  )`);
  await conn.query(`INSERT INTO \`__drizzle_migrations\` (\`hash\`, \`created_at\`) VALUES ('0006_fast_harrier', 1780780340063)`);
  console.log("✓ Migration 0006 recorded in journal");
} catch (e) {
  console.log("⚠ Journal:", e.message.substring(0, 100));
}

// Verify
const [cols] = await conn.query("SHOW COLUMNS FROM user_profiles");
console.log("\nuser_profiles columns:", cols.map(c => c.Field).join(", "));

const [credCols] = await conn.query("SHOW COLUMNS FROM user_credentials");
console.log("user_credentials columns:", credCols.map(c => c.Field).join(", "));

const [tables2] = await conn.query("SHOW TABLES");
console.log("All tables:", tables2.map(t => Object.values(t)[0]).join(", "));

await conn.end();
