import "dotenv/config";
import { getAllLocals } from "./server/db";
import * as fs from "fs";

async function main() {
  const allLocals = await getAllLocals();
  const filtered = allLocals.filter(r => r.jobBoard && r.jobBoard.trim() !== '');
  const data = filtered.map(r => ({
    localNumber: r.localNumber,
    city: r.city,
    state: r.state,
    jobBoard: r.jobBoard
  }));
  fs.writeFileSync("/home/ubuntu/all-locals-jobboards.json", JSON.stringify(data, null, 2));
  console.log(`Found ${data.length} locals with job board URLs`);
  for (const r of data) {
    console.log(`#${r.localNumber} - ${r.city}, ${r.state}: ${r.jobBoard}`);
  }
  process.exit(0);
}

main();
