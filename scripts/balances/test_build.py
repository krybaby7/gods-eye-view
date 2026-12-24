"""Small, synthetic extraction tests. Run with python3 -B scripts/balances/test_build.py."""

import csv
import io
import json
import tempfile
import unittest
from datetime import date
from pathlib import Path
from zipfile import ZipFile

from build import build, food_rows, energy_rows

HEADER = ("Area Code,Area Code (M49),Area,Item Code,Item Code (FBS),Item,"
          "Element Code,Element,Year Code,Year,Unit,Value,Flag,Note\n")
FBS = "FoodBalanceSheets_E_All_Data_(Normalized).csv"


def country(area, m49, item="2511", element="5511", unit="1000 t",
            value=100, flag="I", year="2024"):
    name = "Wheat and products" if item == "2511" else "Grand Total"
    return [area, "'" + m49, "Place", item, "S" + item, name, element,
            "Measure", year, year, unit, value, flag, ""]


def write_food(path, rows):
    file = io.StringIO()
    file.write(HEADER)
    csv.writer(file).writerows(rows)
    with ZipFile(path, "w") as z:
        z.writestr(FBS, file.getvalue())


def series(key, values, **changes):
    return json.dumps({
        "series_id": "INTL." + key + "-EGY-QBTU.A",
        "source": "EIA, U.S. Energy Information Administration",
        "units": "quadrillion Btu", "copyright": "None",
        "geography": "EGY", "f": "A",
        "last_updated": "2026-03-11T23:34:50Z",
        "data": values, **changes,
    }) + "\n"


class BuildTests(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.base = Path(work.name)
        self.food = self.base / "food.zip"
        self.energy = self.base / "energy.zip"
        self.baci = self.base / "baci.zip"
        with ZipFile(self.baci, "w") as z:
            z.writestr("country_codes_V202601.csv",
                       "country_code,country_iso3\n818,EGY\n156,CHN\n")

    def test_country_and_item_scopes(self):
        write_food(self.food, [
            country(59, "818"),
            country(59, "818", year="2019"),
            country(59, "818", "2901", "664", "kcal/cap/d", value=2000, flag="E"),
            country(59, "818", element="5611", flag="L", value=87),
            country(41, "156", value=3), country(351, "159", value=999),
            country(231, "840", value=13), country(5000, "001", value=999),
        ])
        result = build(self.food, None, self.baci, date(2026, 12, 24))
        self.assertEqual(result["sources"]["food"]["accessed"], "2026-12-24")
        self.assertEqual(result["coverage"]["food"]["areas"], 3)
        data = result["data"]
        self.assertEqual(set(data), {"EGY/2511/2024", "USA/2511/2024", "CHN/2511/2024"})
        self.assertEqual(data["CHN/2511/2024"]["production"], 3)
        egypt = data["EGY/2511/2024"]
        self.assertEqual(egypt["total"], 2000)
        self.assertEqual(egypt["flags"]["total"], "E")
        self.assertEqual(egypt["flags"]["imports"], "L")
        self.assertIsNone(egypt["imports"])

    def test_bad_units_duplicates_and_missing_mappings(self):
        for rows, reason in [
            ([country(59, "818", unit="kg")], "Unexpected unit"),
            ([country(59, "818")] * 2, "Duplicate measurement"),
            ([country(59, "818", value="inf")], "Invalid number"),
            ([country(59, "044")], "Unmapped"),
        ]:
            with self.subTest(reason=reason):
                write_food(self.food, rows)
                with ZipFile(self.food) as z, self.assertRaisesRegex(ValueError, reason):
                    food_rows(z, {818: "EGY"})

    def test_only_consistent_eia_series_and_units(self):
        with ZipFile(self.energy, "w") as z:
            z.writestr("INTL.txt", (
                series("4413-1", [["2024", "ie"], ["2023", 0]]) +
                series("4413-2", [["2024", 5], ["2023", 4]]) +
                series("44-2", [["2024", 10], ["2023", "--"]]) +
                series("26-2", [["2024", 12]])  # detailed gas, different national scope
            ))
        result = build(None, self.energy, None)
        data = result["data"]
        self.assertIsNone(data["EGY/4413/2024"]["production"])
        self.assertEqual(data["EGY/4413/2024"]["flags"]["production"], "ie")
        self.assertEqual(data["EGY/4413/2024"]["consumption"], 5)
        self.assertEqual(data["EGY/4413/2024"]["total"], 10)
        self.assertEqual(data["EGY/4413/2023"]["production"], 0)
        self.assertIsNone(data["EGY/4413/2023"]["total"])

    def test_reject_unknown_rights_and_wrong_units(self):
        for changes in [{"units": "barrels"}, {"copyright": "Restricted"}]:
            with ZipFile(self.energy, "w") as z:
                z.writestr("INTL.txt", series("4411-1", [["2024", 5]], **changes))
            with ZipFile(self.energy) as z, self.assertRaisesRegex(ValueError, "rights"):
                energy_rows(z)


if __name__ == "__main__":
    unittest.main()
