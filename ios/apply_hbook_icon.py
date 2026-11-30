#!/usr/bin/env python3
"""Replace all generated app-icon catalog images before Xcode compiles Assets.car."""
from pathlib import Path
import json
import subprocess
import sys

root = Path(sys.argv[1]).resolve()
master = Path(sys.argv[2]).resolve()
if not master.is_file() or master.stat().st_size < 3000:
    raise SystemExit("Hbook master PNG is missing")

catalogs = sorted(root.rglob("AppIcon.appiconset"))
if not catalogs:
    raise SystemExit("No AppIcon.appiconset in generated iOS project")
count = 0
for catalog in catalogs:
    manifest = catalog / "Contents.json"
    if not manifest.is_file():
        raise SystemExit(f"Missing Contents.json: {catalog}")
    contents = json.loads(manifest.read_text())
    images = contents.get("images", [])
    if not images:
        raise SystemExit(f"No icon slots in {catalog}")
    for idx, entry in enumerate(images):
        size_text = entry.get("size", "1024x1024")
        scale_text = entry.get("scale", "1x")
        try:
            points = float(size_text.split("x")[0])
            multiplier = float(scale_text.rstrip("x"))
            pixels = round(points * multiplier)
        except (ValueError, IndexError):
            raise SystemExit(f"Unexpected icon slot: {entry}")
        if pixels < 16 or pixels > 1024:
            raise SystemExit(f"Invalid icon pixel size: {pixels}")
        target_name = f"hbook-icon-{idx}-{pixels}.png"
        target = catalog / target_name
        if pixels == 1024:
            target.write_bytes(master.read_bytes())
        else:
            subprocess.run(["sips", "-s", "format", "png",
                            "-z", str(pixels), str(pixels),
                            str(master), "--out", str(target)],
                           check=True, stdout=subprocess.DEVNULL)
        entry["filename"] = target_name
        count += 1
    manifest.write_text(json.dumps(contents, ensure_ascii=False, indent=2) + "\n")
print(f"Applied H-BOOK art to {count} icon slots in {len(catalogs)} catalogs")
