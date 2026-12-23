"""Turn raw calendar events into flight legs, driven by parser.yml."""
import html
import re
from datetime import datetime
from zoneinfo import ZoneInfo


def _find(pattern, text):
    match = re.search(pattern, text) if pattern else None
    return {k: (v or "").strip() for k, v in match.groupdict().items()} if match else {}


def _clock(value):
    return f"{value[:2]}:{value[2:]}" if re.fullmatch(r"\d{4}", value or "") else value or ""


def _date(rule, block, event):
    if rule.get("source") == "event_start":
        return event["start"][:10]
    value = _find(rule.get("regex"), block).get("date")
    if not value:
        return event["start"][:10]
    return datetime.strptime(value, rule["format"]).date().isoformat()


def _legs(event, profile):
    text = event.get("description", "")
    patterns = profile["leg"]
    report = profile.get("report", {})
    pending = _find(report.get("first_day"), text).get("report", "")
    if profile.get("split"):
        blocks = re.split(profile["split"], text)[1:]
    else:
        blocks = [text]
    legs = []
    for block in blocks:
        if profile.get("split"):
            found = {}
            for pattern in patterns:
                found.update(_find(pattern, block))
            matches = [found] if found.get("flight") else []
        else:
            matches = [m.groupdict() for m in re.finditer(patterns[0], block)]
        if not matches:
            continue
        date = _date(profile.get("date", {}), block, event)
        day = [{**{k: (v or "").strip() for k, v in m.items()}, "date": date} for m in matches]
        day[0]["report"], pending = pending, ""
        day[-1]["hotel"] = _find(profile.get("hotel"), block).get("hotel", "")
        pending = _find(report.get("next_day"), block).get("report", "")
        legs += day
    for leg in legs:
        for key in ("departure", "arrival", "report"):
            leg[key] = _clock(leg.get(key))
        if profile.get("unescape_html"):
            leg.update({k: html.unescape(v) for k, v in leg.items() if isinstance(v, str)})
    return legs


def parse(events, config, wanted=None):
    profiles = [p for p in config.get("profiles", []) if not wanted or p["name"] in wanted]
    legs = {}
    for event in events:
        text = event.get("description", "")
        profile = next((p for p in profiles if p["detect"] in text), None)
        found = _legs(event, profile) if profile else []
        if not profile and not config.get("hide_unmatched", True):
            found = [{"date": event["start"][:10], "flight": event.get("summary", "")}]
        for leg in found:
            key = tuple(leg.get(k, "") for k in ("date", "flight", "origin", "destination"))
            legs.setdefault(key, {}).update({k: v for k, v in leg.items() if v})
    return sorted(legs.values(), key=lambda leg: leg["date"])


def next_flight_day(legs, timezone):
    today = datetime.now(ZoneInfo(timezone)).date().isoformat()
    upcoming = [leg for leg in legs if leg["date"] >= today]
    if not upcoming:
        return None, False, []
    day = upcoming[0]["date"]
    return day, day == today, [leg for leg in upcoming if leg["date"] == day]
