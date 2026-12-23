import json
import secrets

from flask import Blueprint, Response, abort, redirect, render_template, request, url_for

from werkzeug.security import check_password_hash, generate_password_hash

from . import refdb, store
from .auth import FILE as AUTH
from .config import PILOTS, load, read_text, save, save_text
from .weather import FILE as WEATHER
from .sync import sync_pilot, wake

bp = Blueprint("admin", __name__)
TOKEN = secrets.token_urlsafe(32)
TABS = ("clock", *PILOTS, "databases", "account", "preview")
EDITABLE = ("clock", *PILOTS)


@bp.before_request
def csrf():
    if request.method == "POST" and request.form.get("token") != TOKEN:
        abort(403)


def yaml_file(tab, kind):
    if tab not in PILOTS:
        return "appdata/interface/clock.yml"
    return f"users/{tab}/{'parser' if kind == 'parser' else 'display'}.yml"


@bp.route("/")
def home():
    return redirect(url_for("admin.tab", tab="clock"))


@bp.route("/tab/<tab>", methods=["GET", "POST"])
def tab(tab):
    if tab not in TABS:
        abort(404)
    error = None
    texts = {}
    if tab in EDITABLE:
        kinds = ("display", "parser") if tab in PILOTS else ("display",)
        texts = {kind: read_text(yaml_file(tab, kind)) for kind in kinds}
    if request.method == "POST" and texts:
        kind = request.form.get("kind", "display")
        text = request.form["yaml"].replace("\r\n", "\n")
        texts[kind] = text
        try:
            save_text(yaml_file(tab, kind), text)
            return redirect(url_for("admin.tab", tab=tab))
        except Exception as problem:
            error = f"Not saved: {problem}"
    calendar = status = name = None
    if tab in PILOTS:
        calendar = load(f"users/{tab}/calendar.yml")
        status = store.read(tab)
        name = load(f"users/{tab}/pilot.yml").get("name", "")
    return render_template("admin.html", tab=tab, tabs=TABS, texts=texts, error=error, message=request.args.get("message"),
                           calendar=calendar, status=status, token=TOKEN,
                           name=name, weather=load(WEATHER))


@bp.post("/name/<pilot>")
def pilot_name(pilot):
    if pilot not in PILOTS:
        abort(404)
    save(f"users/{pilot}/pilot.yml", {"name": request.form.get("name", "").strip()})
    return redirect(url_for("admin.tab", tab=pilot))


@bp.post("/weather")
def weather_settings():
    settings = load(WEATHER)
    for key in ("city", "units"):
        settings[key] = request.form.get(key, "").strip()
    if request.form.get("api_key", "").strip():
        settings["api_key"] = request.form["api_key"].strip()
    save(WEATHER, settings)
    return redirect(url_for("admin.tab", tab="clock"))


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


@bp.post("/password")
def password():
    settings = load(AUTH)
    new = request.form.get("new", "")
    if not check_password_hash(settings.get("password_hash", ""), request.form.get("current", "")):
        message = "Current password is wrong."
    elif len(new) < 8 or new != request.form.get("confirm"):
        message = "New password needs 8 characters and a matching confirmation."
    else:
        settings["password_hash"] = generate_password_hash(new)
        save(AUTH, settings)
        message = "Password changed."
    return redirect(url_for("admin.tab", tab="account", message=message))


@bp.route("/database/<table>.xlsx")
def database_export(table):
    if table not in refdb.TABLES:
        abort(404)
    return Response(refdb.export_xlsx(table),
                    mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f"attachment; filename={table}.xlsx"})


@bp.post("/database/<table>")
def database_import(table):
    if table not in refdb.TABLES:
        abort(404)
    try:
        count = refdb.import_xlsx(table, request.files["file"].stream)
        message = f"Imported {count} rows into {table}."
    except Exception as problem:
        message = f"Import failed: {problem}"
    return redirect(url_for("admin.tab", tab="databases", message=message))
