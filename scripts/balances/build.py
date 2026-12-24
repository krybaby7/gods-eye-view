"""Build the domestic context used by the commerce views. Python 3.10+, offline."""

import argparse
import csv
import hashlib
import io
import json
import math
import os
import re
import tempfile
from collections import Counter
from datetime import date, datetime, timezone
from pathlib import Path
from zipfile import ZipFile


YEARS = ("2022", "2023", "2024")
# Crosswalks point to broader national balances, never direct estimates of
# the use of a specific HS grade. Keep leading zeroes. Skip ambiguous headings.
FOOD = {
    "2511": ["1001"],   # wheat and meslin
    "2513": ["1003"],   # barley
    "2514": ["1005"],   # maize
    "2515": ["1002"],   # rye
    "2516": ["1004"],   # oats
    "2518": ["1007"],   # sorghum
    "2807": ["1006"],   # rice
    "2531": ["0701"],   # potatoes
    "2532": ["071410"], # cassava
    "2533": ["071420"], # sweet potatoes
    "2542": ["1701"],   # sugar (raw equivalent)
    "2552": ["1202"],   # groundnuts
    "2555": ["1201"],   # soybeans
    "2557": ["1206"],   # sunflower seeds
    "2571": ["1507"],   # soy oil
    "2572": ["1508"],   # groundnut oil
    "2574": ["1514"],   # rape and mustard oil
    "2577": ["1511"],   # palm oil
    "2580": ["1509"],   # olive oil
    "2601": ["0702"],   # tomatoes
    "2611": ["080510", "080521", "080522", "080529"],
    "2612": ["080550"], # lemons and limes
    "2613": ["080540"], # grapefruit
    "2617": ["080810"], # apples
    "2619": ["080410"], # dates
    "2620": ["0806"],   # grapes
    "2630": ["0901"],   # coffee
    "2633": ["1801"],   # cocoa
    "2635": ["0902"],   # tea
    "2731": ["0201", "0202"],
    "2732": ["0204"],
    "2733": ["0203"],
    "2734": ["0207"],
    "2745": ["0409"],   # honey
}
ENERGY = {
    "4411": ("Coal", ["2701"]),
    "4413": ("Natural gas", ["271111", "271121"]),
    "4415": ("Petroleum and other liquids", ["2709", "2710"]),
}
ELEMENTS = {
    "5511": "production", "5611": "imports", "5911": "exports",
    "5072": "stockVariation", "5301": "domesticSupply", "664": "kcal",
}
# Non-matching FAO M49 / BACI geographies. 159 aggregates mainland China,
# Hong Kong, Macao and Taiwan and cannot replace 156 (mainland China).
M49_OVERRIDES = {
    159: None, 158: "TWN", 250: "FRA", 356: "IND", 578: "NOR",
    756: "CHE", 840: "USA",
}
SERIES = re.compile(r"INTL\.(441[135]|44)-([12])-([A-Z]{3})-QBTU\.A")


def sha256(path):
    with open(path, "rb") as stream:
        h = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
        return h.hexdigest()


def country_codes(path):
    with ZipFile(path) as z:
        names = [n for n in z.namelist() if re.fullmatch(
            r"country_codes_V\d+\.csv", Path(n).name)]
        if len(names) != 1:
            raise ValueError("Expected one BACI country dictionary")
        with io.TextIOWrapper(z.open(names[0]), encoding="utf-8-sig") as f:
            codes = {int(row["country_code"]): row["country_iso3"]
                     for row in csv.DictReader(f)}
    codes.update(M49_OVERRIDES)
    return codes


def assign(row, key, value, flag):
    if key in row:
        raise ValueError(f"Duplicate measurement for {key}")
    if value is not None and not math.isfinite(value):
        raise ValueError(f"Invalid number for {key}")
    row[key] = value
    row.setdefault("flags", {})[key] = flag


def food_rows(z, countries):
    """FAOSTAT Food Balances. Keep the original thousand tonnes, kcal and flags."""
    result, names = {}, {}
    name = "FoodBalanceSheets_E_All_Data_(Normalized).csv"
    with io.TextIOWrapper(z.open(name), encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f)
        columns = next(reader)
        if columns[:14] != [
            "Area Code", "Area Code (M49)", "Area", "Item Code",
            "Item Code (FBS)", "Item", "Element Code", "Element",
            "Year Code", "Year", "Unit", "Value", "Flag", "Note",
        ]:
            raise ValueError("Unexpected Food Balances columns")
        for row in reader:
            if row[9] not in YEARS or row[6] not in ELEMENTS:
                continue
            area, m49, _, item, _, label, element, _, _, year, unit, raw, flag = row[:13]
            if (item not in FOOD and (item, element) != ("2901", "664")) or int(area) >= 500:
                continue
            iso = countries.get(int(m49.lstrip("'")))
            if not iso:
                if int(m49.lstrip("'")) == 159:
                    continue
                raise ValueError(f"Unmapped national food area {m49}")
            expected = "kcal/cap/d" if element == "664" else "1000 t"
            if unit != expected:
                raise ValueError(f"Unexpected unit for {item}/{element} ({unit})")
            if names.setdefault(item, label) != label:
                raise ValueError(f"Conflicting product labels for {item}")
            value = float(raw) if raw and flag != "L" else None
            record = result.setdefault((iso, item, year), {})
            assign(record, ELEMENTS[element], value, flag)
    return result, names, "-".join(f"{p:02d}" for p in z.getinfo(name).date_time[:3])


def energy_rows(z):
    """Match only total energy series. EIA's detailed fuel tables use other scopes."""
    result, updates = {}, set()
    with z.open("INTL.txt") as stream:
        for line in stream:
            if b"QBTU.A" not in line:
                continue
            row = json.loads(line)
            m = SERIES.fullmatch(row.get("series_id", ""))
            if not m:
                continue
            item, activity, iso = m.groups()
            if iso in {"WLD", "SUN", "YUG", "SCG", "CSK", "DDR", "WAK"}:
                continue
            if item == "44" and activity != "2":
                continue
            if (row["geography"] != iso or row["f"] != "A" or
                    row["units"] != "quadrillion Btu" or row["copyright"] != "None" or
                    row["source"] != "EIA, U.S. Energy Information Administration"):
                raise ValueError(f"Check units and rights for {row['series_id']}")
            if iso == "XKS":
                iso = "KOS"
            updated = row["last_updated"][:10]
            key = "production" if activity == "1" else "consumption"
            for year, raw in row["data"]:
                if year not in YEARS:
                    continue
                updates.add(updated)
                rec = result.setdefault((iso, item, year), {})
                # Keep non-numeric markers (e.g. 'ie' or '--') as flags.
                numeric = type(raw) in (int, float)
                assign(rec, key, raw if numeric else None, "EIA" if numeric else raw)
                rec.setdefault("updated", {})[key] = updated
    if not updates:
        raise ValueError("No compatible EIA international energy series")
    return result, max(updates)


def build(food, energy, baci, food_accessed=None):
    sources, groups, data, coverage = {}, {}, {}, {}

    def collect(family, rows, grand, field):
        counts = Counter()
        areas = set()
        for (iso, item, year), row in rows.items():
            if item == grand or not any(v is not None for k, v in row.items()
                                        if k not in {"flags", "updated"}):
                continue
            total = rows.get((iso, grand, year), {})
            if field in total:
                assign(row, "total", total[field], total["flags"][field])
                if "updated" in total:
                    row["updated"]["total"] = total["updated"][field]
            data[f"{iso}/{item}/{year}"] = row
            counts[year] += 1
            areas.add(iso)
        if not areas:
            raise ValueError(f"No national {family} records")
        coverage[family] = {"areas": len(areas), "rowsByYear": dict(counts)}

    if food:
        if not baci:
            raise ValueError("--food needs --baci for the country dictionary")
        with ZipFile(food) as z:
            rows, labels, version = food_rows(z, country_codes(baci))
        accessed = food_accessed or datetime.fromtimestamp(
            food.stat().st_mtime, timezone.utc).date()
        sources["food"] = {"version": version, "sha256": sha256(food),
                           "accessed": accessed.isoformat(),
                           "countryDictionaryArchive": sha256(baci)}
        for item, codes in FOOD.items():
            if item in labels:
                groups[item] = {"family": "food", "item": labels[item], "codes": codes}
        collect("food", rows, "2901", "kcal")
    if energy:
        with ZipFile(energy) as z:
            rows, version = energy_rows(z)
        sources["energy"] = {"version": version, "sha256": sha256(energy)}
        for item, (label, codes) in ENERGY.items():
            groups[item] = {"family": "energy", "item": label, "codes": codes}
        collect("energy", rows, "44", "consumption")
    return {"version": 1, "sources": sources, "groups": groups,
            "coverage": coverage, "data": data}


def main():
    args = argparse.ArgumentParser(description=__doc__)
    for name in ("food", "energy", "baci", "out"):
        args.add_argument("--" + name, type=Path, required=(name == "out"))
    args.add_argument("--food-accessed", type=date.fromisoformat,
                      help="FAO acquisition date, defaults to food ZIP modification date in UTC.")
    opts = args.parse_args()
    if not (opts.food or opts.energy):
        args.error("Supply --food and --baci, --energy, or both sets.")
    if opts.out.resolve() in {p.resolve() for p in (opts.food, opts.baci, opts.energy) if p}:
        args.error("Choose a different output path from the input archives.")
    result = build(opts.food, opts.energy, opts.baci, opts.food_accessed)
    opts.out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=opts.out.parent, delete=False) as f:
        temp = Path(f.name)
        json.dump(result, f, sort_keys=True, allow_nan=False, separators=(",", ":"))
    os.replace(temp, opts.out)
    print(json.dumps({k: result[k] for k in ("sources", "coverage")}, indent=2))


if __name__ == "__main__":
    main()
