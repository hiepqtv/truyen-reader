"""Build separate, licensed dictionary data for Hbook's offline QT-style lookup."""
import json
import re
import sys
import unicodedata
import zipfile
from pathlib import Path

def han(s):
    return bool(s) and all(
        0x3400 <= ord(c) <= 0x9fff or 0xf900 <= ord(c) <= 0xfaff or
        0x20000 <= ord(c) <= 0x33479 or c == "\u3007" for c in s
    )

def load_cvdict(path):
    result = {}
    for line in Path(path).read_text(encoding="utf-8-sig").splitlines():
        match = re.match(r"^(\S+) (\S+) \[[^\]]*\] /(.*)/$", line)
        if not match:
            continue
        trad, simp, glosses = match.groups()
        if not han(trad) or not han(simp) or max(len(trad), len(simp)) > 16:
            continue
        for sense in glosses.split("/"):
            sense = re.sub(r"^\s*\([^)]*\)\s*", "", sense).strip()
            sense = re.split(r";|；", sense, maxsplit=1)[0].strip()
            sense = re.sub(r"\s*\([^)]*\)\s*$", "", sense).strip()
            if not sense or len(sense) > 85 or len(sense.split()) > 12:
                continue
            if any(han(c) for c in sense) or re.match(r"^(CL:|xem |biến thể của |cách viết khác|viết tắt của )", sense, re.I):
                continue
            if not any(c.isalpha() for c in sense):
                continue
            for word in (trad, simp):
                result.setdefault(word, unicodedata.normalize("NFC", sense))
            break
    return result

def load_unihan(path):
    readings, variants = {}, {}
    with zipfile.ZipFile(path) as archive:
        for name in archive.namelist():
            if not name.endswith(".txt"):
                continue
            for line in archive.read(name).decode("utf-8").splitlines():
                fields = line.split("\t", 2)
                if len(fields) != 3 or not fields[0].startswith("U+"):
                    continue
                cp, prop, value = fields
                if prop not in ("kVietnamese", "kTraditionalVariant", "kSimplifiedVariant"):
                    continue
                char = chr(int(cp[2:], 16))
                if prop == "kVietnamese" and value.strip():
                    readings[char] = unicodedata.normalize("NFC", value.split()[0]).lower()
                elif prop != "kVietnamese":
                    variants.setdefault(char, []).extend(chr(int(code[2:], 16)) for code in re.findall(r"U\+[0-9A-F]+", value))
    for char, peers in variants.items():
        if char not in readings:
            for peer in peers:
                if peer in readings:
                    readings[char] = readings[peer]
                    break
    return readings

def main():
    cvdict, unihan, destination = sys.argv[1:4]
    phrases, readings = load_cvdict(cvdict), load_unihan(unihan)
    if len(phrases) < 50000 or len(readings) < 5000:
        raise SystemExit(f"QT dictionary data incomplete: {len(phrases)} phrases, {len(readings)} readings")
    data = json.dumps({"phrases": phrases, "readings": readings}, ensure_ascii=False, separators=(",", ":"))
    Path(destination).write_text("/* CVDICT by Phong Phan, CC BY-SA 4.0; Unicode Unihan 17.0.0. See QT-DATA-LICENSES.txt. */\nwindow.HbookQTData="+data+";\n", encoding="utf-8")
    print(f"Hbook QT: {len(phrases)} entries and {len(readings)} readings")

if __name__ == "__main__":
    main()
