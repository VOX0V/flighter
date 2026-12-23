import time

from flask import Flask, jsonify

from . import store, sync
from .config import PILOTS, VERSION


def create_api():
    app = Flask(__name__)

    @app.route("/status")
    def status():
        result = {"version": VERSION}
        for number, pilot in enumerate(PILOTS, 1):
            result[f"cal{number}_connected"] = store.read(pilot)["ok"]
        result["next_refresh_seconds"] = max(0, int(sync.next_run - time.time()))
        return jsonify(result)

    return app
