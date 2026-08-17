import "dotenv/config";
import mysql from "mysql2/promise";

const conn = await mysql.createConnection(process.env.DATABASE_URL);
const [rows] = await conn.execute(
  "SELECT * FROM locals WHERE local_number = 222"
);
if (rows.length > 0) {
  const local = rows[0];
  console.log("=== Local 222 Database Record ===");
  for (const [key, val] of Object.entries(local)) {
    if (val) console.log(`${key}: ${val}`);
  }
} else {
  console.log("Local 222 NOT FOUND in database");
}
await conn.end();
