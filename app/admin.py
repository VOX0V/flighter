import json
import secrets

from flask import Blueprint, Response, abort, redirect, render_template, request, url_for

from . import store
from .config import PILOTS, load, read_text, save, save_text
from .sync import sync_pilot, wake

bp = Blueprint("admin", __name__)
TOKEN = secrets.token_urlsafe(32)
TABS = ("clock", *PILOTS, "preview")


@bp.before_request
def csrf():
    if request.method == "POST" and request.form.get("token") != TOKEN:
        abort(403)


def yaml_file(tab):
    return "appdata/interface/clock.yml" if tab == "clock" else f"users/{tab}/display.yml"


@bp.route("/")
def home():
    return redirect(url_for("admin.tab", tab="clock"))


@bp.route("/tab/<tab>", methods=["GET", "POST"])
def tab(tab):
    if tab not in TABS:
        abort(404)
    error = None
    text = "" if tab == "preview" else read_text(yaml_file(tab))
    if request.method == "POST" and tab != "preview":
        text = request.form["yaml"].replace("\r\n", "\n")
        try:
            save_text(yaml_file(tab), text)
            return redirect(url_for("admin.tab", tab=tab))
        except Exception as problem:
            error = f"Not saved: {problem}"
    calendar = status = None
    if tab in PILOTS:
        calendar = load(f"users/{tab}/calendar.yml")
        status = store.read(tab)
    return render_template("admin.html", tab=tab, tabs=TABS, text=text, error=error,
                           calendar=calendar, status=status, token=TOKEN)


@bp.post("/calendar/<pilot>")
def calendar(pilot):
    if pilot not in PILOTS:
        abort(404)
    name = f"users/{pilot}/calendar.yml"
    settings = load(name)
    for key in ("provider", "username", "calendar"):
        settings[key] = request.form.get(key, "").strip()
    for key in ("url", "password"):  # blank keeps the stored secret
        if request.form.get(key, "").strip():
            settings[key] = request.form[key].strip()
    if settings["provider"] != load(name).get("provider"):
        store.clear(pilot)
        if not request.form.get("url", "").strip():
            settings.pop("url", None)
    save(name, settings)
    wake.set()
    return redirect(url_for("admin.tab", tab=pilot))


@bp.post("/sync/<pilot>")
def sync(pilot):
    if pilot not in PILOTS:
        abort(404)
    sync_pilot(pilot)
    return redirect(url_for("admin.tab", tab=pilot))


@bp.route("/export/<pilot>.json")
def export(pilot):
    if pilot not in PILOTS:
        abort(404)
    return Response(json.dumps(store.read(pilot), indent=2, ensure_ascii=False),
                    mimetype="application/json",
                    headers={"Content-Disposition": f"attachment; filename={pilot}-raw.json"})
