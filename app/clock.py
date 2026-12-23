from flask import Blueprint, jsonify, render_template

from . import store
from .config import PILOTS, load
from .parser import parse

bp = Blueprint("clock", __name__)


@bp.route("/")
def index():
    return render_template("clock.html")


@bp.route("/state")
def state():
    pilots = []
    for pilot in PILOTS:
        display = load(f"users/{pilot}/display.yml")
        data = store.read(pilot)
        fields = display.get("fields", ["start", "end", "summary", "location"])
        events = parse(data["events"], None)
        pilots.append({
            "display": display,
            "ok": data["ok"],
            "events": [{key: event.get(key, "") for key in ["start", "end", *fields]}
                       for event in events],
        })
    return jsonify(clock=load("appdata/interface/clock.yml"), pilots=pilots)
