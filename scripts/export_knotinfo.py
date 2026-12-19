#!/usr/bin/env python3
"""Export KnotInfo knots up to 12 crossings to data/knotinfo_raw.json.

Data: C. Livingston and A. H. Moore, KnotInfo: Table of Knot Invariants, knotinfo.org.
Accessed through the database_knotinfo package (GPL), pinned below.
"""
import json
import sys
from pathlib import Path

PINNED = "2026.12.16"
FIELDS = [
    "name", "braid_notation", "crossing_number", "three_genus", "braid_index",
    "signature", "jones_polynomial", "conway_polynomial", "alexander_polynomial",
    "determinant", "symmetry_type",
]

try:
    import database_knotinfo
    from database_knotinfo import link_list
except ImportError:
    sys.exit("database_knotinfo is not installed: pip install database_knotinfo (Arch-based systems: pacman -S python-database-knotinfo)")

version = getattr(database_knotinfo, "__version__", None)
if version is None:
    try:
        from importlib.metadata import version as _v
        version = _v("database_knotinfo")
    except Exception:
        version = "unknown"
if version != PINNED:
    print(f"warning: database_knotinfo {version} differs from pinned {PINNED}", file=sys.stderr)

rows = link_list()[1:]  # row 0 is the header description
out = []
for r in rows:
    cn = r.get("crossing_number", "")
    if not cn.isdigit() or int(cn) > 12:
        continue
    out.append({k: r.get(k, "") for k in FIELDS})

dest = Path(__file__).resolve().parent.parent / "data" / "knotinfo_raw.json"
dest.write_text(json.dumps({"source": "KnotInfo (Livingston and Moore), knotinfo.org",
                            "database_knotinfo_version": version,
                            "knots": out}, indent=1))
print(f"{len(out)} entries written to {dest.relative_to(dest.parent.parent)}")
