"""
Rate limiting by client IP.

On Render the app sits behind a proxy, so uvicorn must be started with
--proxy-headers (see Dockerfile) for the real client IP to be used.
Set REDIS_URL if more than one server instance ever runs, so limits are shared.
"""
import os

from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(
    key_func=get_remote_address,
    storage_uri=os.getenv("REDIS_URL") or "memory://",
    enabled=os.getenv("RATE_LIMIT", "true").lower() not in ("0", "false", "off"),
)
