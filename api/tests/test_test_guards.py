"""The root autouse guards in tests/conftest.py (W2-I5) hold for tests outside tests/commerce."""

import httpx
import pytest

from app.core.ratelimit import ORDER_RATE_LIMIT, get_order_limiter, order_limiter
from app.main import app
from app.services import email as email_service


def test_email_module_refuses_network_and_is_disabled() -> None:
    assert email_service.get_settings().emails_enabled is False
    assert email_service.email_config() is None
    transport = email_service.TRANSPORT
    assert isinstance(transport, httpx.MockTransport)
    with httpx.Client(transport=transport) as c, pytest.raises(AssertionError, match="send email"):
        c.post("https://api.resend.com/emails", json={})


@pytest.mark.parametrize("_run", [1, 2])
def test_each_test_gets_a_fresh_real_limiter(_run: int) -> None:
    limiter = app.dependency_overrides[get_order_limiter]()
    assert limiter is not order_limiter
    assert limiter.limit == ORDER_RATE_LIMIT
    # Uses up the whole minute; the second run would get a 429 if limiters were shared.
    assert all(limiter.hit("203.0.113.7").allowed for _ in range(ORDER_RATE_LIMIT))
    assert not limiter.hit("203.0.113.7").allowed
