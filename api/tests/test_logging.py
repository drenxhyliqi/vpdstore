"""app.core.logging: `app.*` INFO lines reach one formatted stderr handler; idempotent."""

import logging
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path

import pytest

from app.core.logging import APP_LOGGER, AppStderrHandler, configure_logging

API_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture
def fresh_app_logger() -> Iterator[logging.Logger]:
    """The `app` logger with no handlers; its previous state is restored afterwards."""
    log = logging.getLogger(APP_LOGGER)
    saved = (log.handlers[:], log.level, log.propagate)
    log.handlers.clear()
    yield log
    log.handlers[:], log.level, log.propagate = saved[0], saved[1], saved[2]


def _ours(log: logging.Logger) -> list[logging.Handler]:
    return [h for h in log.handlers if isinstance(h, AppStderrHandler)]


def test_info_line_reaches_the_handler_formatted(
    fresh_app_logger: logging.Logger, capsys: pytest.CaptureFixture[str]
) -> None:
    configure_logging()
    assert fresh_app_logger.level == logging.INFO and fresh_app_logger.propagate is False
    logging.getLogger("app.services.email").info("Order %s created", "VPD-2026-000001")
    logging.getLogger("app.services.email").debug("not shown")
    err = capsys.readouterr().err
    line = next(l for l in err.splitlines() if "VPD-2026-000001" in l)
    assert " INFO app.services.email: Order VPD-2026-000001 created" in line
    assert line[:4].isdigit()  # starts with the time
    assert "not shown" not in err


def test_calling_twice_adds_no_duplicate(
    fresh_app_logger: logging.Logger, capsys: pytest.CaptureFixture[str]
) -> None:
    configure_logging()
    configure_logging()
    assert len(_ours(fresh_app_logger)) == 1
    logging.getLogger("app.x").warning("once-only")
    assert capsys.readouterr().err.count("once-only") == 1


def test_app_import_configures_it() -> None:
    import app.main  # noqa: F401  (create_app() ran at import)

    assert len(_ours(logging.getLogger(APP_LOGGER))) == 1


def test_lines_show_under_uvicorn_log_config() -> None:
    """As `uvicorn app.main:app` runs it: uvicorn's dictConfig first, then the app import."""
    code = (
        "import logging, logging.config, uvicorn.config\n"
        "logging.config.dictConfig(uvicorn.config.LOGGING_CONFIG)\n"
        "import app.main\n"
        "app.main.create_app()\n"
        "logging.getLogger('app.services.orders').info('PROBE-INFO')\n"
    )
    out = subprocess.run(
        [sys.executable, "-c", code], cwd=API_DIR, capture_output=True, text=True, timeout=60
    )
    assert out.returncode == 0, out.stderr
    lines = [l for l in out.stderr.splitlines() if "PROBE-INFO" in l]
    assert len(lines) == 1 and " INFO app.services.orders: PROBE-INFO" in lines[0]
