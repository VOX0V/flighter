import logging
import time

import requests

from .config import load

FILE = "appdata/interface/weather.yml"
_cache = {"key": None, "until": 0, "data": None}


def current():
    settings = load(FILE)
    api_key = settings.get("api_key")
    if not api_key:
        return None
    params = {"q": settings.get("city", "Montreal,CA"), "units": settings.get("units", "metric"),
              "lang": "en", "appid": api_key}
    key = tuple(params.values())
    if _cache["key"] == key and time.time() < _cache["until"]:
        return _cache["data"]
    try:
        response = requests.get("https://api.openweathermap.org/data/2.5/weather",
                                params=params, timeout=10)
        response.raise_for_status()
        body = response.json()
        data = {"city": body["name"], "temp": round(body["main"]["temp"]),
                "feels": round(body["main"]["feels_like"]),
                "text": body["weather"][0]["description"],
                "unit": "°F" if params["units"] == "imperial" else "°C"}
    except Exception as error:
        # The message may contain the API key: log the type only.
        logging.warning("Weather failed: %s", type(error).__name__)
        data = None
    _cache.update(key=key, data=data,
                  until=time.time() + 60 * max(5, settings.get("refresh_minutes", 15)))
    return data
