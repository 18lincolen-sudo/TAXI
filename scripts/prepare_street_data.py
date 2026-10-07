#!/usr/bin/env python3
"""Convert the Israeli city/street CSV into small UTF-8 files grouped by city.

The source file is kept unchanged. By default this script reads ``cities.csv``
from the repository root (Windows-1255) and writes:

    public/data/streets/index.json
    public/data/streets/by-city/<city_code>.json

The index is small enough to load once. The browser can then request only the
street list for the city selected in the order form.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
REQUIRED_COLUMNS = {
    "region_code",
    "region_name",
    "city_code",
    "city_name",
    "street_code",
    "street_name",
    "street_name_status",
    "official_code",
}


def clean(value: Any) -> str:
    return str(value or "").strip()


def read_source(path: Path, encoding: str) -> tuple[dict[str, dict[str, Any]], int]:
    cities: dict[str, dict[str, Any]] = {}
    # city_code is unique in the provided dataset. Keep a per-city dictionary
    # keyed by official_code so synonyms become aliases instead of duplicate
    # selectable streets.
    grouped: dict[str, dict[str, dict[str, Any]]] = defaultdict(dict)
    row_count = 0

    with path.open("r", encoding=encoding, newline="") as source:
        reader = csv.DictReader(source)
        columns = set(reader.fieldnames or [])
        missing = REQUIRED_COLUMNS - columns
        if missing:
            raise ValueError(
                "Missing required CSV columns: " + ", ".join(sorted(missing))
            )

        for line_number, raw in enumerate(reader, start=2):
            row_count += 1
            row = {key: clean(value) for key, value in raw.items() if key}
            city_code = row.get("city_code", "")
            city_name = row.get("city_name", "")
            street_name = row.get("street_name", "")
            if not city_code or not city_name:
                raise ValueError(f"Missing city code/name at CSV line {line_number}")
            if not street_name:
                continue

            city = cities.setdefault(
                city_code,
                {
                    "cityCode": city_code,
                    "name": city_name,
                    "regionCode": row.get("region_code", ""),
                    "regionName": row.get("region_name", ""),
                },
            )
            if city["name"] != city_name:
                raise ValueError(
                    f"City code {city_code} maps to multiple names: "
                    f"{city['name']!r} and {city_name!r}"
                )

            street_code = row.get("street_code", "")
            official_code = row.get("official_code", "") or street_code
            if not official_code:
                # Keep rows usable even when the source has no official code.
                official_code = street_name

            street = grouped[city_code].setdefault(
                official_code,
                {
                    "streetCode": official_code,
                    "name": "",
                    "aliases": set(),
                },
            )
            status = row.get("street_name_status", "").casefold()
            is_official = status == "official" or street_code == official_code
            if is_official:
                # Prefer the row whose street code is the canonical official
                # code. Fall back to another official label if necessary.
                if not street["name"] or street_code == official_code:
                    previous = street["name"]
                    street["name"] = street_name
                    if previous and previous != street_name:
                        street["aliases"].add(previous)
            else:
                street["aliases"].add(street_name)

    for city_code, city in cities.items():
        entries = []
        for item in grouped[city_code].values():
            name = item["name"]
            aliases = sorted(alias for alias in item["aliases"] if alias != name)
            # A row can be marked as a synonym while its canonical row is
            # missing from this extract. Retain that name as a selectable
            # fallback instead of dropping the street altogether.
            if not name and aliases:
                name = aliases.pop(0)
            if not name:
                continue
            entries.append(
                {
                    "streetCode": item["streetCode"],
                    "name": name,
                    "aliases": aliases,
                }
            )

        entries.sort(key=lambda entry: (entry["name"].casefold(), entry["streetCode"]))
        city["streetCount"] = len(entries)
        city["streets"] = entries

    return cities, row_count


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as output:
        json.dump(value, output, ensure_ascii=False, separators=(",", ":"))
        output.write("\n")


def convert(source: Path, output_dir: Path, encoding: str) -> dict[str, int]:
    cities, row_count = read_source(source, encoding)
    by_city_dir = output_dir / "by-city"
    by_city_dir.mkdir(parents=True, exist_ok=True)

    index_cities = []
    for city_code, city in sorted(
        cities.items(), key=lambda item: (item[1]["name"].casefold(), item[0])
    ):
        streets = city.pop("streets")
        write_json(
            by_city_dir / f"{city_code}.json",
            {"cityCode": city_code, "cityName": city["name"], "streets": streets},
        )
        index_cities.append(city)

    index_path = output_dir / "index.json"
    write_json(
        index_path,
        {
            "schemaVersion": 1,
            "sourceEncoding": encoding,
            "cityCount": len(index_cities),
            "cities": index_cities,
        },
    )

    return {
        "sourceRows": row_count,
        "cities": len(index_cities),
        "streets": sum(city["streetCount"] for city in index_cities),
        "indexBytes": index_path.stat().st_size,
        "cityFiles": len(index_cities),
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--input",
        type=Path,
        default=ROOT / "cities.csv",
        help="Source CSV path (default: repository-root/cities.csv)",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=ROOT / "public" / "data" / "streets",
        help="Output directory for index and per-city JSON files",
    )
    parser.add_argument(
        "--encoding",
        default="cp1255",
        help="Source CSV encoding (default: cp1255 / Windows-1255)",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    source = args.input.resolve()
    output_dir = args.output_dir.resolve()
    if not source.is_file():
        print(f"Source CSV not found: {source}", file=sys.stderr)
        return 2

    try:
        stats = convert(source, output_dir, args.encoding)
    except (OSError, UnicodeError, csv.Error, ValueError) as error:
        print(f"Street data conversion failed: {error}", file=sys.stderr)
        return 1

    print(f"Converted {source.name} using {args.encoding} to UTF-8 JSON.")
    print(f"Cities: {stats['cities']}; street entries: {stats['streets']}; source rows: {stats['sourceRows']}.")
    print(f"Index: {output_dir / 'index.json'} ({stats['indexBytes']:,} bytes)")
    print(f"Per-city files: {output_dir / 'by-city'} ({stats['cityFiles']} files)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
