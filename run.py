import logging
import threading

from waitress import serve

from app import create_admin, create_clock
from app.api import create_api
from app.config import load, seed
from app.sync import run_forever

logging.basicConfig(level=logging.INFO)

if __name__ == "__main__":
    seed()
    ports = load("appdata/interface/app.yml").get("ports", {})
    threading.Thread(target=run_forever, daemon=True).start()
    threading.Thread(
        target=serve, args=(create_clock(),),
        kwargs={"host": "0.0.0.0", "port": ports.get("clock", 8071)}, daemon=True,
    ).start()
    threading.Thread(
        target=serve, args=(create_api(),),
        kwargs={"host": "0.0.0.0", "port": ports.get("api", 8072)}, daemon=True,
    ).start()
    serve(create_admin(), host="0.0.0.0", port=ports.get("admin", 8070))
