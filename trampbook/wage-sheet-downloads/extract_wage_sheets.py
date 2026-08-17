"""
IBEW Wage Sheet Image → JSON Extractor
=======================================
Uses Google Gemini Vision API to extract structured wage data
from images (jpg, jpeg, png) in the wage-sheet-downloads directory.

Usage:
    pip install google-generativeai Pillow
    python extract_wage_sheets.py

Output:
    Creates new_local_{number}.json in the same directory for each image.
    Skips PDFs (not image files) and files that already have output.
"""

import os
import re
import sys
import json
import time
import base64
import mimetypes
from pathlib import Path

try:
    import google.generativeai as genai
except ImportError:
    print("ERROR: google-generativeai not installed.")
    print("Run: pip install google-generativeai Pillow")
    sys.exit(1)

# ── Configuration ─────────────────────────────────────────────────────────────
SCRIPT_DIR = Path(__file__).parent.resolve()
OUTPUT_DIR = SCRIPT_DIR  # Output JSON files in the same directory as images
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}
MODEL_NAME = "gemini-2.5-flash"

# ── Gemini API Setup ──────────────────────────────────────────────────────────
API_KEY = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
if not API_KEY:
    print("ERROR: No API key found.")
    print("Set GEMINI_API_KEY or GOOGLE_API_KEY environment variable.")
    print('  e.g. $env:GEMINI_API_KEY = "your-key-here"')
    sys.exit(1)

genai.configure(api_key=API_KEY)

# ── Extraction Prompt ─────────────────────────────────────────────────────────
EXTRACTION_PROMPT = """You are an expert at reading IBEW (International Brotherhood of Electrical Workers) 
wage sheet documents. Extract ALL text and data from this image and return it as a single, 
well-structured JSON object.

RULES:
1. The JSON must be valid and parseable.
2. Return ONLY the JSON object, no markdown fencing, no commentary.
3. Extract every piece of information visible: local number, addresses, phone numbers, 
   contacts, dates, wage rates, fringe benefits, apprentice scales, etc.
4. Use descriptive field names in snake_case.
5. Numeric values for dollar amounts and percentages should be numbers, not strings.
6. Group related data logically (e.g., wage_rates as an array of objects, 
   fringe_benefits as an object, contacts as an array).
7. Include a "source_file" field with the original filename.
8. Include a "document_title" field summarizing what the document is.
9. If there are multiple wage rate tables or sections, capture ALL of them.
10. For apprentice rate tables, include the percentage, hours, and dollar amount.
11. Preserve the exact classification names as shown in the document.

Return the complete JSON object now:"""


def get_local_number(filename: str) -> str:
    """Extract the local number from a filename like 'local_42.jpeg' → '42'."""
    match = re.search(r"local_(\d+)", filename, re.IGNORECASE)
    return match.group(1) if match else None


def get_image_files(directory: Path) -> list[Path]:
    """Get all image files in the directory, sorted by local number."""
    files = []
    for f in directory.iterdir():
        if f.is_file() and f.suffix.lower() in IMAGE_EXTENSIONS:
            files.append(f)
    # Sort by local number numerically
    files.sort(key=lambda f: int(get_local_number(f.name) or 0))
    return files


def extract_from_image(image_path: Path) -> dict:
    """Send an image to Gemini Vision and extract structured JSON."""
    mime_type = mimetypes.guess_type(str(image_path))[0] or "image/jpeg"

    # Read and encode the image
    with open(image_path, "rb") as f:
        image_data = f.read()

    # Build the request
    model = genai.GenerativeModel(MODEL_NAME)
    response = model.generate_content(
        [
            EXTRACTION_PROMPT,
            {"mime_type": mime_type, "data": image_data},
        ],
        generation_config=genai.GenerationConfig(
            temperature=0.1,  # Low temp for accurate extraction
            max_output_tokens=8192,
        ),
    )

    # Parse the response text as JSON
    raw_text = response.text.strip()

    # Strip markdown code fences if present
    if raw_text.startswith("```"):
        # Remove opening fence (```json or ```)
        raw_text = re.sub(r"^```(?:json)?\s*\n?", "", raw_text)
        # Remove closing fence
        raw_text = re.sub(r"\n?```\s*$", "", raw_text)

    return json.loads(raw_text)


def main():
    print("=" * 60)
    print("  IBEW Wage Sheet Extractor")
    print("=" * 60)
    print(f"  Source dir:  {SCRIPT_DIR}")
    print(f"  Output dir:  {OUTPUT_DIR}")
    print(f"  Model:       {MODEL_NAME}")
    print()

    image_files = get_image_files(SCRIPT_DIR)
    if not image_files:
        print("No image files found in the directory.")
        return

    print(f"Found {len(image_files)} image(s) to process:\n")

    success_count = 0
    skip_count = 0
    error_count = 0

    for img_path in image_files:
        local_num = get_local_number(img_path.name)
        if not local_num:
            print(f"  ⚠  Skipping {img_path.name} (can't parse local number)")
            skip_count += 1
            continue

        output_filename = f"new_local_{local_num}.json"
        output_path = OUTPUT_DIR / output_filename

        # Check if output already exists
        if output_path.exists():
            print(f"  ⏭  {img_path.name} → {output_filename} (already exists, skipping)")
            skip_count += 1
            continue

        print(f"  🔍 Processing {img_path.name} → {output_filename} ...", end=" ", flush=True)

        try:
            extracted_data = extract_from_image(img_path)

            # Ensure source_file is set
            if "source_file" not in extracted_data:
                extracted_data["source_file"] = img_path.name

            # Write JSON output
            with open(output_path, "w", encoding="utf-8") as f:
                json.dump(extracted_data, f, indent=2, ensure_ascii=False)

            print("✅")
            success_count += 1

            # Rate limiting: small delay between API calls
            time.sleep(1)

        except json.JSONDecodeError as e:
            print(f"❌ JSON parse error: {e}")
            error_count += 1
        except Exception as e:
            print(f"❌ Error: {e}")
            error_count += 1

    print()
    print("─" * 60)
    print(f"  Results: {success_count} extracted, {skip_count} skipped, {error_count} errors")
    print("─" * 60)


if __name__ == "__main__":
    main()
