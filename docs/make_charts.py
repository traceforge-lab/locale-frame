"""Rebuild the README figure from the shop example: python docs/make_charts.py (needs Node and Playwright)."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "docs"))
import svgchart  # noqa: E402

out = tempfile.mkdtemp()
subprocess.run(["node", "bin/locale-frame.mjs", "run", "examples/shop/locale-frame.json", "--out", out],
               cwd=ROOT, capture_output=True)
report = json.loads((Path(out) / "report.json").read_text())

columns, cells = [], {}
for run in report["runs"]:
    column = f"{run['screen']}\n{run['viewport']}"
    if column not in columns:
        columns.append(column)
    cells[(run["locale"], column)] = run.get("findings", [])

rows = []
for locale, label in (("en", "English (source)"), ("pt", "Portuguese"), ("pseudo", "Pseudo-locale (+40%)")):
    row = []
    for column in columns:
        found = cells[(locale, column)]
        if not found:
            row.append(("good", "✓ fits"))
        else:
            keys = sorted({f["keys"][0]["key"].split(".")[-1] for f in found if f["keys"]})
            row.append(("bad", f"✗ {keys[0]}" + (f" +{len(keys) - 1}" if len(keys) > 1 else "")))
    rows.append((label, row))

lint = len(report["lint"])
svgchart.matrix(
    ROOT / "docs/findings.svg",
    "Clipped or broken text by locale, screen, and viewport",
    "Each red cell names the translation key behind the defect LocaleFrame found on that render (+n more keys).",
    columns, rows,
    [("good", "no defect"), ("bad", "defect, labelled with its key")],
    note=f"A file-only check (lint) flags {lint} key; on screen LocaleFrame traces "
         f"{report['summary']['findings']} defects to {report['summary']['keys']} keys. English alone shows none.",
)
print("wrote docs/findings.svg")
