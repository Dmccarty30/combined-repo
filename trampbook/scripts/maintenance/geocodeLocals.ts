import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { locals } from "../drizzle/schema";
import { eq, isNull, or } from "drizzle-orm";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, "../.env") });

const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;

async function geocode(address: string) {
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${GOOGLE_MAPS_API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();
    
    if (data.status === "OK" && data.results && data.results[0]) {
      return {
        lat: data.results[0].geometry.location.lat.toString(),
        lng: data.results[0].geometry.location.lng.toString()
      };
    }
  } catch (error) {
    console.error(`Error geocoding ${address}:`, error);
  }
  return null;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL not found in .env");
    return;
  }

  const connection = await mysql.createConnection(process.env.DATABASE_URL);
  const db = drizzle(connection);

  console.log("Fetching locals missing coordinates...");
  const missingLocals = await db.select().from(locals).where(
    or(isNull(locals.lat), isNull(locals.lng))
  );

  console.log(`Found ${missingLocals.length} locals to geocode.`);

  for (const local of missingLocals) {
    const address = local.address ? local.address.replace(/\n/g, ", ") : `${local.city}, ${local.state}`;
    console.log(`Geocoding Local ${local.localNumber}: ${address}...`);
    
    const coords = await geocode(address);
    if (coords) {
      console.log(`  Result: ${coords.lat}, ${coords.lng}`);
      await db.update(locals)
        .set({ lat: coords.lat, lng: coords.lng })
        .where(eq(locals.id, local.id));
    } else {
      console.log(`  Failed to geocode.`);
    }
    
    // Rate limit
    await new Promise(resolve => setTimeout(resolve, 200));
  }

  console.log("Geocoding complete.");
  await connection.end();
}

main().catch(console.error);
