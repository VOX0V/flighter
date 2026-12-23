from flask import Blueprint, jsonify, render_template

from . import refdb, store, weather
from .config import PILOTS, load
from .parser import next_flight_day, parse

bp = Blueprint("clock", __name__)


@bp.route("/")
def index():
    return render_template("clock.html")


@bp.route("/state")
def state():
    codes, names = refdb.codes(), refdb.airports()
    pilots = []
    for pilot in PILOTS:
        display = load(f"users/{pilot}/display.yml")
        data = store.read(pilot)
        result = {"name": load(f"users/{pilot}/pilot.yml").get("name") or display.get("title", pilot),
                  "ok": data["ok"], "date": None, "today": False, "legs": [], "status": [],
                  "fields": [], "error": None}
        try:
            config = load(f"users/{pilot}/parser.yml")
            result["fields"] = config.get("fields", [])
            legs = parse(data["events"], config, codes)
            (result["date"], result["today"], result["legs"], result["status"]) = next_flight_day(
                legs, config.get("timezone", "America/Toronto"))
            if config.get("airport_names", True):
                for leg in result["legs"]:
                    for key in ("origin", "destination"):
                        leg[f"{key}_name"] = names.get(leg.get(key, ""), "")
        except Exception as error:
            result["error"] = f"Parser error: {type(error).__name__}"
        pilots.append(result)
    return jsonify(clock=load("appdata/interface/clock.yml"), pilots=pilots,
                   weather=weather.current())
