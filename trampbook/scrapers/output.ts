/**
 * JSONL output writer — writes normalized listings to .jsonl files
 * with optional schema validation.
 */

import * as fs from "fs";
import * as path from "path";
import {
  NormalizedJobListing,
  validateJobListing,
  ValidationError,
} from "../shared/jobListingSchema";

export interface WriteOptions {
  /** Output directory (default: ./output) */
  outputDir?: string;
  /** Whether to validate each listing before writing */
  validate?: boolean;
  /** Whether to skip invalid listings (vs throw) */
  skipInvalid?: boolean;
}

export interface WriteResult {
  filepath: string;
  listingsWritten: number;
  listingsSkipped: number;
  validationErrors: Array<{ index: number; errors: ValidationError[] }>;
}

/**
 * Sort listing keys alphabetically for deterministic JSONL output.
 */
function sortedListing(listing: NormalizedJobListing): Record<string, any> {
  const keys = Object.keys(listing).sort();
  const out: Record<string, any> = {};
  for (const k of keys) {
    out[k] = (listing as any)[k];
  }
  return out;
}

function listingToJsonlLine(listing: NormalizedJobListing): string {
  return JSON.stringify(sortedListing(listing)) + "\n";
}

/**
 * Write listings to a JSONL file. Creates per-board files or one combined file.
 */
export function writeListings(
  listings: NormalizedJobListing[],
  label: string,
  options: WriteOptions = {},
): WriteResult {
  const outDir = options.outputDir || path.resolve(process.cwd(), "output", "scrapes");
  fs.mkdirSync(outDir, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filepath = path.join(outDir, `${label}_${timestamp}.jsonl`);

  const result: WriteResult = {
    filepath,
    listingsWritten: 0,
    listingsSkipped: 0,
    validationErrors: [],
  };

  const stream = fs.createWriteStream(filepath, { flags: "w" });

  for (let i = 0; i < listings.length; i++) {
    const listing = listings[i];

    if (options.validate !== false) {
      const errors = validateJobListing(listing);
      if (errors.length > 0) {
        result.validationErrors.push({ index: i, errors });
        if (options.skipInvalid) {
          result.listingsSkipped++;
          continue;
        } else {
          stream.end();
          throw new Error(
            `Validation failed for listing at index ${i}: ${JSON.stringify(errors)}`,
          );
        }
      }
    }

    stream.write(listingToJsonlLine(listing));
    result.listingsWritten++;
  }

  stream.end();
  return result;
}

/**
 * Write listings to per-board JSONL files, one file per board.
 */
export function writePerBoard(
  boardListings: Map<number, NormalizedJobListing[]>,
  options: WriteOptions = {},
): WriteResult[] {
  const results: WriteResult[] = [];
  for (const [localNum, listings] of boardListings) {
    const label = `local_${localNum}`;
    results.push(writeListings(listings, label, options));
  }
  return results;
}

/**
 * Write a combined JSONL file with all boards.
 */
export function writeCombined(
  allListings: NormalizedJobListing[],
  options: WriteOptions = {},
): WriteResult {
  return writeListings(allListings, "combined", options);
}
