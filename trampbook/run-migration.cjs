const mysql = require('mysql2/promise');
const fs = require('fs');
require('dotenv').config();
async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  const sql = fs.readFileSync('./drizzle/0008_job_call_automation.sql', 'utf8');
  const statements = sql.split(';').map(s => s.trim()).filter(s => s.length > 0 && !s.startsWith('--'));
  for (const stmt of statements) {
    try {
      await conn.execute(stmt);
      console.log('OK:', stmt.substring(0, 60) + '...');
    } catch (err) {
      if (err.code === 'ER_TABLE_EXISTS_ERROR' || err.code === 'ER_DUP_KEYNAME') {
        console.log('SKIP (exists):', stmt.substring(0, 60));
      } else {
        console.error('ERROR:', err.message, '\nSQL:', stmt.substring(0, 100));
      }
    }
  }
  await conn.end();
  console.log('Migration complete.');
}
main();
