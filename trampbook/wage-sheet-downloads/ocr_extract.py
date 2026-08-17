"""
IBEW Wage Sheet Image OCR → JSON Extractor
===========================================
Uses Tesseract OCR to extract text from image files (jpg, jpeg, png)
in the wage-sheet-downloads directory. Outputs one JSON file per image
in the same directory, named after the local number.

Usage:
    python extract_wage_sheets.py
"""

import os
import re
import json
import sys
from pathlib import Path
from PIL import Image

try:
    import pytesseract
except ImportError:
    print("ERROR: pytesseract not installed.")
    print("Run: pip install pytesseract Pillow")
    sys.exit(1)

# ── Configuration ─────────────────────────────────────────────────────────────
SCRIPT_DIR = Path(__file__).parent.resolve()
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}


def get_local_number(filename: str) -> str | None:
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
    """Run Tesseract OCR on an image and return structured output."""
    img = Image.open(image_path)

    # Run OCR with good settings for wage sheets
    ocr_data = pytesseract.image_to_data(img, output_type=pytesseract.Output.DICT)

    # Build full text
    full_text = pytesseract.image_to_string(img)
    full_text = full_text.strip()

    # Also get word-level confidence for reporting
    confidences = [c for c in ocr_data["conf"] if c >= 0]  # -1 means no confidence
    avg_conf = sum(confidences) / len(confidences) if confidences else 0

    # Extract blocks (paragraphs/sections) from the OCR data
    blocks = []
    current_block = []
    current_block_num = None

    for i in range(len(ocr_data["text"])):
        block_num = ocr_data["block_num"][i]
        text = ocr_data["text"][i].strip()
        conf = ocr_data["conf"][i]
        left = ocr_data["left"][i]
        top = ocr_data["top"][i]
        width = ocr_data["width"][i]
        height = ocr_data["height"][i]

        if not text and current_block and block_num != current_block_num:
            # Empty text and new block → end the current block
            if current_block:
                blocks.append(current_block)
                current_block = []

        if text:
            if block_num != current_block_num and current_block:
                blocks.append(current_block)
                current_block = []
            current_block_num = block_num
            current_block.append({
                "text": text,
                "confidence": int(conf),
                "bbox": [int(left), int(top), int(left + width), int(top + height)],
            })

    if current_block:
        blocks.append(current_block)

    # Try to identify header info from the first few lines
    lines = full_text.split("\n")
    lines = [l.strip() for l in lines if l.strip()]

    local_num = get_local_number(image_path.name)

    return {
        "source_file": image_path.name,
        "local_number": int(local_num) if local_num else None,
        "document_title": f"IBEW Local {local_num} Wage Sheet",
        "ocr_engine": "Tesseract",
        "average_confidence": round(avg_conf, 1),
        "total_blocks": len(blocks),
        "total_lines": len(lines),
        "extracted_text": full_text,
        "lines": lines,
    }


def main():
    print("=" * 60)
    print("  IBEW Wage Sheet OCR Extractor")
    print("=" * 60)
    print(f"  Directory: {SCRIPT_DIR}")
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

        output_filename = f"local_{local_num}.json"
        output_path = SCRIPT_DIR / output_filename

        # Check if output already exists
        if output_path.exists():
            print(f"  ⏭  {img_path.name} → {output_filename} (already exists)")
            skip_count += 1
            continue

        print(f"  🔍 {img_path.name} ({img_path.stat().st_size // 1024} KB) → ", end="", flush=True)

        try:
            extracted_data = extract_from_image(img_path)

            # Write JSON output
            with open(output_path, "w", encoding="utf-8") as f:
                json.dump(extracted_data, f, indent=2, ensure_ascii=False)

            print(f"✅  ({len(extracted_data['lines'])} lines, {extracted_data['average_confidence']}% conf)")
            success_count += 1

        except Exception as e:
            print(f"❌ Error: {e}")
            error_count += 1

    print()
    print("─" * 60)
    print(f"  Results: {success_count} extracted, {skip_count} skipped, {error_count} errors")
    print("─" * 60)


if __name__ == "__main__":
    main()
