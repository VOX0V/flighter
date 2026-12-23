import logging
import threading
import time
from datetime import datetime, timedelta, timezone

from . import store
from .calendars import PROVIDERS
from .config import PILOTS, load

wake = threading.Event()
next_run = 0.0


def sync_pilot(pilot):
    settings = load(f"users/{pilot}/calendar.yml")
    provider = PROVIDERS.get(settings.get("provider"))
    if not provider:
        store.clear(pilot)
        return
    options = load("appdata/interface/app.yml").get("sync", {})
    now = datetime.now(timezone.utc)
    try:
        events = provider(settings,
                          now - timedelta(days=options.get("past_days", 7)),
                          now + timedelta(days=options.get("future_days", 30)))
        store.write(pilot, sorted(events, key=lambda event: event["start"]))
    except Exception as error:
        # Never store or log the message: it may contain the secret URL.
        status = getattr(getattr(error, "response", None), "status_code", "")
        message = f"{type(error).__name__} {status}".strip()
        logging.warning("Sync failed for %s: %s", pilot, message)
        store.write(pilot, error=message)


def run_forever():
    global next_run
    while True:
        wake.clear()
        minutes = 15
        try:
            minutes = load("appdata/interface/app.yml").get("sync", {}).get("interval_minutes", 15)
            for pilot in PILOTS:
                sync_pilot(pilot)
        except Exception as error:
            logging.error("Sync loop error: %s", type(error).__name__)
        next_run = time.time() + max(1, minutes) * 60
        wake.wait(max(1, minutes) * 60)
