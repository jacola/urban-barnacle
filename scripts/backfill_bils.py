"""Resume a one-time import of public Bils stat history for the local directory."""
import argparse
import datetime as dt
import json
import re
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CACHE = ROOT / ".cache" / "bils"
OUTPUT = DATA / "backfill" / "bils"
BASE = "https://nodejs.bils.ca/api/character/"


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(value, separators=(",", ":"), sort_keys=True) + "\n")
    temp.replace(path)


def fetch(route):
    request = urllib.request.Request(BASE + route, headers={"User-Agent": "PowerRank historical stats import/1.0"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code == 404 and route.startswith("profile/"):
                return None
            if error.code != 429 and error.code < 500:
                raise
            wait = error.headers.get("Retry-After", "")
            time.sleep(max(60 * 2**attempt, int(wait) if wait.isdigit() else 0))
        except (OSError, ValueError):
            time.sleep(5 * 2**attempt)
    raise RuntimeError(f"Repeated failures fetching {route}")


def measurement(date, vita, mana, power):
    if not isinstance(date, str) or not all(type(v) is int for v in (vita, mana, power)):
        return None
    if vita <= 0 or mana < 0 or power != vita + 2 * mana:
        return None
    try:
        return dt.date.fromisoformat(date).isoformat(), [vita, mana]
    except ValueError:
        return None


def profile_days(key, profile):
    if profile is None or profile == {}:
        return {}
    if not isinstance(profile, dict) or profile.get("char_name_lower") != key or "stats" not in profile:
        raise ValueError(f"Unexpected profile for {key}")
    days = {}
    for row in profile["stats"] or []:
        result = measurement(row.get("date"), row.get("vita"), row.get("mana"), row.get("power"))
        if result:
            days[result[0]] = result[1]
    return days


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, help="maximum uncached profiles to request")
    args = parser.parse_args()
    ranked = json.loads((DATA / "players.json").read_text())["players"]
    keys = set(json.loads((DATA / "directory.json").read_text())["entries"]) | set(ranked)
    if not all(re.fullmatch("[a-z0-9_]+", key) for key in keys):
        raise ValueError("Invalid character key")
    shards = {path.stem: json.loads(path.read_text()) for path in OUTPUT.glob("*.json")}
    dirty = set()

    def merge(key, days):
        if days:
            shards.setdefault(key[0], {}).setdefault(key, {}).update(days)
            dirty.add(key[0])

    index = CACHE / "index.json"
    if not index.exists():
        latest = {}
        for row in fetch("stats"):
            key = row["chl"]
            if key in keys:
                result = measurement(row.get("vmd"), row.get("v"), row.get("m"), row.get("p"))
                if result:
                    latest[key] = dict([result])
        write(index, latest)
    latest = json.loads(index.read_text())
    for key, days in latest.items():
        if key in keys:
            merge(key, days)
    pending = []
    for key in keys:
        path = CACHE / "profiles" / f"{key}.json"
        if path.exists():
            merge(key, json.loads(path.read_text()))
        else:
            pending.append(key)
    pending.sort(key=lambda k: (k not in latest, k not in ranked, k))
    completed = len(keys) - len(pending)
    failures = []

    def checkpoint():
        for prefix in dirty:
            write(OUTPUT / f"{prefix}.json", shards[prefix])
        dirty.clear()
        print(f"{completed}/{len(keys)} profiles checked; {len(failures)} failed; "
              f"{sum(len(s) for s in shards.values())} characters, "
              f"{sum(len(d) for s in shards.values() for d in s.values())} dated records", flush=True)

    checkpoint()
    try:
        for key in pending[:args.limit]:
            time.sleep(1)
            try:
                days = profile_days(key, fetch("profile/" + key))
            except (ValueError, RuntimeError) as error:
                print(f"{key}: {error}", flush=True)
                failures.append(key)
                if len(failures) >= 20:
                    raise
                continue
            write(CACHE / "profiles" / f"{key}.json", days)
            merge(key, days)
            completed += 1
            if completed % 50 == 0:
                checkpoint()
    finally:
        checkpoint()
    if failures:
        raise SystemExit("Rerun to retry: " + ", ".join(failures))


if __name__ == "__main__":
    main()
