import icalendar
import recurring_ical_events


def events_from_ics(text, start, end):
    calendar = icalendar.Calendar.from_ical(text)
    result = []
    for item in recurring_ical_events.of(calendar).between(start, end):
        begin = item.get("DTSTART")
        finish = item.get("DTEND")
        result.append({
            "uid": str(item.get("UID", "")),
            "start": begin.dt.isoformat() if begin else "",
            "end": finish.dt.isoformat() if finish else "",
            "summary": str(item.get("SUMMARY", "")),
            "location": str(item.get("LOCATION", "")),
            "description": str(item.get("DESCRIPTION", "")),
            "raw": item.to_ical().decode("utf-8", "replace"),
        })
    return result
