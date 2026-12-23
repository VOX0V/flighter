"""Authentication module. Add a provider to PROVIDERS to extend it."""
import os

from flask import Response, request
from werkzeug.security import check_password_hash, generate_password_hash

from .config import load, save

FILE = "appdata/interface/auth.yml"


def basic(settings):
    if not settings.get("password_hash"):
        password = os.getenv("FLIGHTER_ADMIN_PASSWORD")
        if not password:
            return Response("Set FLIGHTER_ADMIN_PASSWORD and restart.", 503)
        settings["password_hash"] = generate_password_hash(password)
        save(FILE, settings)
    given = request.authorization
    if (given and given.type == "basic"
            and given.username == settings.get("username", "admin")
            and check_password_hash(settings["password_hash"], given.password or "")):
        return None
    return Response("Login required", 401, {"WWW-Authenticate": 'Basic realm="flighter"'})


PROVIDERS = {"basic": basic}


def protect(app):
    @app.before_request
    def check():
        settings = load(FILE)
        if settings.get("enabled", True) is False:
            return None
        provider = PROVIDERS.get(settings.get("provider", "basic"))
        return provider(settings) if provider else Response("Unknown auth provider", 503)
