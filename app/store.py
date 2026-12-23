import json
import sqlite3
from contextlib import closing
from datetime import datetime, timezone

from .config import DATA


def _connect():
    db = sqlite3.connect(DATA / "appdata/databases/flighter.db", timeout=10)
    db.execute("CREATE TABLE IF NOT EXISTS sync "
               "(pilot TEXT PRIMARY KEY, ok INTEGER, error TEXT, synced_at TEXT, events TEXT)")
    return db


def read(pilot):
    with closing(_connect()) as db:
        row = db.execute("SELECT ok, error, synced_at, events FROM sync WHERE pilot=?",
                         (pilot,)).fetchone()
    if not row:
        return {"ok": False, "error": "Never synchronized", "synced_at": None, "events": []}
    return {"ok": bool(row[0]), "error": row[1], "synced_at": row[2], "events": json.loads(row[3])}


def write(pilot, events=None, error=None):
    """On failure, keep the last known events."""
    if events is None:
        events = read(pilot)["events"]
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with closing(_connect()) as db, db:
        db.execute("REPLACE INTO sync VALUES (?,?,?,?,?)",
                   (pilot, error is None, error, now, json.dumps(events)))


def clear(pilot):
    with closing(_connect()) as db, db:
        db.execute("DELETE FROM sync WHERE pilot=?", (pilot,))
