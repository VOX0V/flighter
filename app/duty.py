"""Flight, ground, duty and block times for one day of flights."""
from datetime import datetime, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo

from timezonefinder import TimezoneFinder

_finder = TimezoneFinder()


@lru_cache(maxsize=512)
def _zone_at(latitude, longitude):
    return _finder.timezone_at(lat=latitude, lng=longitude)


def _zone(code, coordinates, overrides):
    if code in overrides:
        return overrides[code]
    try:
        return _zone_at(*map(float, coordinates[code]))
    except (KeyError, TypeError, ValueError):
        return None


def _minutes(start, end):
    """Minutes from start to end, assuming less than 24 hours."""
    if start is None or end is None:
        return None
    return int((end - start).total_seconds() // 60) % 1440


def _at(day, clock, zone=None):
    if not clock:
        return None
    value = datetime.fromisoformat(f"{day}T{clock}")
    return value.replace(tzinfo=ZoneInfo(zone)) if zone else value


def _hours(minutes):
    return "" if minutes is None else f"{minutes // 60}:{minutes % 60:02d}"


def summarize(legs, coordinates, config):
    if not legs:
        return None
    overrides = config.get("timezones") or {}
    zone = lambda code: _zone(code, coordinates, overrides)
    for index, leg in enumerate(legs):
        day = leg["date"]
        origin, destination = zone(leg.get("origin")), zone(leg.get("destination"))
        flight = None
        if origin and destination:
            flight = _minutes(_at(day, leg.get("departure"), origin),
                              _at(day, leg.get("arrival"), destination))
        leg["flt"] = flight
        following = legs[index + 1] if index + 1 < len(legs) else None
        leg["gnd"] = _minutes(_at(day, leg.get("arrival")),
                              _at(day, following.get("departure"))) if following else None

    first, last = legs[0], legs[-1]
    end = last.get("end")
    if not end and last.get("arrival"):
        arrival = _at(last["date"], last["arrival"])
        end = (arrival + timedelta(minutes=config.get("end_after_minutes", 30))).strftime("%H:%M")
    start_zone, end_zone = zone(first.get("origin")), zone(last.get("destination"))
    duty = None
    if first.get("origin") == last.get("destination") or (start_zone and end_zone):
        same = first.get("origin") == last.get("destination")
        duty = _minutes(_at(first["date"], first.get("report"), None if same else start_zone),
                        _at(last["date"], end, None if same else end_zone))
    flights = [leg["flt"] for leg in legs]
    block = None if None in flights else sum(flights)
    return {"report": first.get("report", ""), "end": end or "",
            "duty": _hours(duty), "block": _hours(block)}
