from flask import Blueprint, jsonify, render_template

from . import store, weather
from .config import PILOTS, load
from .parser import next_flight_day, parse

bp = Blueprint("clock", __name__)


@bp.route("/")
def index():
    return render_template("clock.html")


@bp.route("/state")
def state():
    config = load("appdata/interface/parser.yml")
    pilots = []
    for pilot in PILOTS:
        display = load(f"users/{pilot}/display.yml")
        data = store.read(pilot)
        result = {"name": load(f"users/{pilot}/pilot.yml").get("name") or display.get("title", pilot),
                  "ok": data["ok"], "date": None, "today": False, "legs": [], "error": None}
        try:
            legs = parse(data["events"], config, display.get("profiles"))
            result["date"], result["today"], result["legs"] = next_flight_day(
                legs, config.get("timezone", "America/Toronto"))
        except Exception as error:
            result["error"] = f"Parser error: {type(error).__name__}"
        pilots.append(result)
    return jsonify(clock=load("appdata/interface/clock.yml"), pilots=pilots,
                   fields=config.get("fields", []), weather=weather.current())
