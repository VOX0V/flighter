import caldav

from .common import events_from_ics


def fetch(settings, start, end):
    client = caldav.DAVClient(
        url=settings.get("url") or "https://caldav.icloud.com",
        username=settings.get("username"),
        password=settings.get("password"),
    )
    wanted = settings.get("calendar", "").strip()
    calendars = [c for c in client.principal().calendars() if not wanted or c.name == wanted]
    if not calendars:
        raise LookupError("Calendar not found")
    events = []
    for calendar in calendars:
        for item in calendar.search(start=start, end=end, event=True, expand=False):
            events += events_from_ics(item.data, start, end)
    return events
