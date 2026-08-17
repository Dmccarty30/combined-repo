import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const dbUrl = process.env.DATABASE_URL;
const url = new URL(dbUrl.replace('mysql://', 'http://'));
const connection = await mysql.createConnection({
  host: url.hostname,
  port: parseInt(url.port) || 4000,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: url.pathname.slice(1).split('?')[0],
  ssl: { rejectUnauthorized: true },
});

const [rows] = await connection.execute(
  'SELECT localNumber, city, state, jobBoardUrl FROM locals WHERE jobBoardUrl IS NOT NULL AND jobBoardUrl != "" ORDER BY localNumber ASC'
);

console.log(`Total locals with job board URLs: ${rows.length}`);
console.log('---');
rows.forEach(r => {
  console.log(`${r.localNumber}|${r.city || ''}|${r.state || ''}|${r.jobBoardUrl}`);
});

await connection.end();
