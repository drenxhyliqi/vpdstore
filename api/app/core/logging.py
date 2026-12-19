"""Logging for the `app.*` loggers.

uvicorn's log config sets up only the `uvicorn.*` loggers; the root logger has no handler and stays
at WARNING, so without this `log.info(...)` lines in the app vanish and warnings come out bare.
`configure_logging()` gives the `app` logger its own stderr handler with time, level and logger
name. It is called by `create_app()` (every server command, `--reload` included) and by
`get_settings()` (so the production config warning, logged while Settings is first built, is
formatted too). Idempotent: calling it again never adds a second handler.

`propagate=False`, so a root handler configured elsewhere cannot print every line twice. Tests turn
propagation back on (tests/conftest.py) so pytest's `caplog` still sees `app.*` records.

Never log request bodies or personal data (addresses, phones, emails) through these loggers.
"""

import logging
import sys

APP_LOGGER = "app"
LOG_FORMAT = "%(asctime)s %(levelname)s %(name)s: %(message)s"


class AppStderrHandler(logging.StreamHandler):  # type: ignore[type-arg]
    """Writes to whatever `sys.stderr` is at emit time (like logging's last-resort handler), so a
    replaced stderr (pytest capture, a reloader) never leaves it writing to a closed stream."""

    def __init__(self) -> None:
        logging.Handler.__init__(self)
        self.setFormatter(logging.Formatter(LOG_FORMAT))

    @property  # type: ignore[override]
    def stream(self):  # noqa: ANN201
        return sys.stderr


def configure_logging(level: int = logging.INFO) -> None:
    log = logging.getLogger(APP_LOGGER)
    if not any(isinstance(h, AppStderrHandler) for h in log.handlers):
        log.addHandler(AppStderrHandler())
    log.setLevel(level)
    log.propagate = False
