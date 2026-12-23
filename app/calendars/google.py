import requests

from .common import events_from_ics


def fetch(settings, start, end):
    url = settings.get("url", "").strip().replace("webcal://", "https://", 1)
    if not url.startswith("https://"):
        raise ValueError("Invalid URL")
    response = requests.get(url, timeout=30)
    response.raise_for_status()
    return events_from_ics(response.content, start, end)
