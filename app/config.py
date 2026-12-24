import os
import shutil
from pathlib import Path

import yaml

from .version import VERSION

DATA = Path(os.getenv("FLIGHTER_DATA", "/data"))
DEFAULTS = Path(__file__).resolve().parent.parent / "defaults"
BUILD = f"{VERSION}-{os.getenv('APP_VERSION', 'dev')[:7]}"
PILOTS = ("pilot1", "pilot2")


def seed():
    """Copy missing default files into the data folder. Never overwrite."""
    shared = DATA / "appdata/interface/parser.yml"  # from 0.1
    if shared.exists():
        for pilot in PILOTS:
            target = DATA / f"users/{pilot}/parser.yml"
            if not target.exists():
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(shared, target)
    for source in DEFAULTS.rglob("*"):
        target = DATA / source.relative_to(DEFAULTS)
        if source.is_file() and not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
    (DATA / "appdata/databases").mkdir(parents=True, exist_ok=True)
    _upgrade()


def _upgrade():
    """Add settings introduced by newer versions, keeping the user's edits."""
    name = "appdata/interface/clock.yml"
    defaults = yaml.safe_load((DEFAULTS / name).read_text(encoding="utf-8"))
    current = load(name)
    missing = {key: value for key, value in defaults.items() if key not in current}
    if missing:
        with (DATA / name).open("a", encoding="utf-8") as file:
            file.write("\n" + yaml.safe_dump(missing, sort_keys=False))
    hotel = "    hotel: '<p id=\"HotelName\">"
    for pilot in PILOTS:
        path = DATA / f"users/{pilot}/parser.yml"
        text = path.read_text(encoding="utf-8")
        if "    end:" not in text and hotel in text:
            line = "    end: '<p id=\"offDuty\">Off Duty: (?P<end>\\d{2}:\\d{2})'\n"
            path.write_text(text.replace(hotel, line + hotel), encoding="utf-8")


def read_text(name):
    path = DATA / name
    return path.read_text(encoding="utf-8") if path.exists() else ""


def load(name):
    return yaml.safe_load(read_text(name)) or {}


def save_text(name, text):
    if not isinstance(yaml.safe_load(text), dict):
        raise ValueError("The file must contain a YAML mapping.")
    path = DATA / name
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_text(text, encoding="utf-8")
    temp.chmod(0o600)
    temp.replace(path)


def save(name, data):
    save_text(name, yaml.safe_dump(data, sort_keys=False, allow_unicode=True))
