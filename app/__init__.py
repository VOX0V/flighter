from flask import Flask, send_from_directory, url_for
from werkzeug.middleware.proxy_fix import ProxyFix

from .config import BUILD, DATA, VERSION


def _base():
    app = Flask(__name__)
    app.wsgi_app = ProxyFix(app.wsgi_app, x_proto=1, x_host=1, x_prefix=1)

    @app.route("/theme.css")
    def theme():
        return send_from_directory(DATA / "appdata/interface", "board.css")

    @app.context_processor
    def assets():
        def theme_url():
            mtime = int((DATA / "appdata/interface/board.css").stat().st_mtime)
            return url_for("theme", v=f"{BUILD}-{mtime}")

        def asset(name):
            return url_for("static", filename=name, v=BUILD)

        return {"theme_url": theme_url, "asset": asset, "version": VERSION}

    return app


def create_clock():
    from .clock import bp

    app = _base()
    app.register_blueprint(bp)
    return app


def create_admin():
    from .admin import bp as admin_bp
    from .auth import protect
    from .clock import bp as clock_bp

    app = _base()
    app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024
    app.register_blueprint(admin_bp)
    app.register_blueprint(clock_bp, url_prefix="/preview")
    protect(app)
    return app
