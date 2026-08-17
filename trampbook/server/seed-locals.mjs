/**
 * Seed script: Load locals data from JSON into the database.
 * Run with: node server/seed-locals.mjs
 */
import { readFileSync } from "fs";
import mysql from "mysql2/promise";
import dotenv from "dotenv";

dotenv.config();

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL not set");
  process.exit(1);
}

// Read JSON data
const jsonData = JSON.parse(readFileSync("client/public/locals_data.json", "utf-8"));

function extractUrl(text) {
  if (!text) return null;
  const match = text.match(/https?:\/\/[^\s,)}\]"'<>]+/i);
  return match ? match[0] : null;
}

function extractJobBoardUrl(jobBoard) {
  if (!jobBoard) return null;
  if (jobBoard.startsWith("http")) return jobBoard;
  if (jobBoard.startsWith("www.")) return "https://" + jobBoard;
  return extractUrl(jobBoard);
}

async function seed() {
  const connection = await mysql.createConnection(DATABASE_URL);
  console.log(`Seeding ${jsonData.length} locals...`);

  const sql = `INSERT INTO locals (localNumber, city, state, address, email, phone, website, bookSignReq, signBook2, signResignInfo, resignDates, jobBoard, jobBoardUrl, jobLine, signBook2Url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      city = VALUES(city), state = VALUES(state), address = VALUES(address),
      email = VALUES(email), phone = VALUES(phone), website = VALUES(website),
      bookSignReq = VALUES(bookSignReq), signBook2 = VALUES(signBook2),
      signResignInfo = VALUES(signResignInfo), resignDates = VALUES(resignDates),
      jobBoard = VALUES(jobBoard), jobBoardUrl = VALUES(jobBoardUrl),
      jobLine = VALUES(jobLine), signBook2Url = VALUES(signBook2Url)`;

  let success = 0;
  let failed = 0;

  for (const local of jsonData) {
    const signBook2Url = extractUrl(local.signBook2) || extractUrl(local.signResignInfo);
    const jobBoardUrl = extractJobBoardUrl(local.jobBoard);

    try {
      await connection.execute(sql, [
        local.localNumber, local.city || "", local.state || "",
        local.address || null, local.email || null, local.phone || null,
        local.website || null, local.bookSignReq || null, local.signBook2 || null,
        local.signResignInfo || null, local.resignDates || null,
        local.jobBoard || null, jobBoardUrl || null, local.jobLine || null,
        signBook2Url || null,
      ]);
      success++;
    } catch (error) {
      console.error(`  ✗ Local #${local.localNumber}: ${error.message}`);
      failed++;
    }
  }

  console.log(`✓ Seeded ${success} locals (${failed} failed)`);
  await connection.end();
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
