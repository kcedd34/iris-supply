"""Reloads the rushdesk modules when their files change.

IRIS keeps one Python interpreter per process, and web processes live for a long time, so without this a
deployment of new Python files would only take effect once every web process had been recycled.
"""
from __future__ import annotations

import importlib
import os
import sys

ORDER = ["tls", "weather", "lots", "humidity", "delivery", "brief", "loader", "runtime"]
_seen: dict[str, float] = {}


def refresh() -> list[str]:
    """Reloads changed modules in dependency order. Returns the names that were reloaded."""
    reloaded = []
    for name in ORDER:
        module = sys.modules.get(f"rushdesk.{name}")
        if module is None or not getattr(module, "__file__", None):
            continue
        stamp = os.path.getmtime(module.__file__)
        if name not in _seen:
            _seen[name] = stamp
            continue
        if stamp != _seen[name]:
            importlib.reload(module)
            _seen[name] = stamp
            reloaded.append(name)
    return reloaded
