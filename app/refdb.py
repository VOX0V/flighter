"""Reference databases (duty codes, airports) with Excel import and export."""
import io
import sqlite3
from contextlib import closing

from openpyxl import Workbook, load_workbook

from .config import DATA

TABLES = {
    "codes": ["code", "meaning"],
    "airports": ["display", "ICAO", "IATA", "company", "name", "country", "latitude", "longitude"],
}


def _connect():
    db = sqlite3.connect(DATA / "appdata/databases/reference.db", timeout=10)
    new = not db.execute("SELECT 1 FROM sqlite_master WHERE name='codes'").fetchone()
    with db:
        for table, columns in TABLES.items():
            db.execute(f"CREATE TABLE IF NOT EXISTS {table} ({', '.join(columns)})")
        if new:
            db.execute("INSERT INTO codes VALUES ('VAC', 'Vacation')")
    return db


def rows(table):
    with closing(_connect()) as db:
        return db.execute(f"SELECT {', '.join(TABLES[table])} FROM {table}").fetchall()


def codes():
    return {str(code).strip().upper(): str(meaning or code) for code, meaning in rows("codes") if code}


def airports():
    names = {}
    for row in rows("airports"):
        item = dict(zip(TABLES["airports"], row))
        for key in (item["ICAO"], item["IATA"]):
            if key and item["name"]:
                names[str(key).upper()] = item["name"]
    return names


def coordinates():
    result = {}
    for row in rows("airports"):
        item = dict(zip(TABLES["airports"], row))
        for key in (item["ICAO"], item["IATA"]):
            if key:
                result[str(key).upper()] = (item["latitude"], item["longitude"])
    return result


def export_xlsx(table):
    book = Workbook()
    sheet = book.active
    sheet.title = table
    sheet.append(TABLES[table])
    for row in rows(table):
        sheet.append(list(row))
    for line in sheet.iter_rows():
        for cell in line:
            if isinstance(cell.value, str):
                cell.data_type = "s"  # never a formula
    output = io.BytesIO()
    book.save(output)
    return output.getvalue()


def import_xlsx(table, stream):
    """Replace the whole table with the first sheet of the file."""
    columns = TABLES[table]
    data = load_workbook(stream, read_only=True, data_only=True).worksheets[0].iter_rows(values_only=True)
    header = [str(value or "").strip().lower() for value in next(data, [])]
    required = ["code", "meaning"] if table == "codes" else ["iata", "icao", "name"]
    if not all(name in header for name in required):
        raise ValueError(f"Missing columns: {', '.join(required)}")
    index = [header.index(c.lower()) if c.lower() in header else None for c in columns]
    values = [[row[i] if i is not None and i < len(row) else None for i in index]
              for row in data if any(row)]
    if not values:
        raise ValueError("The file has no data rows")
    with closing(_connect()) as db, db:
        db.execute(f"DELETE FROM {table}")
        db.executemany(f"INSERT INTO {table} VALUES ({','.join('?' * len(columns))})", values)
    return len(values)
