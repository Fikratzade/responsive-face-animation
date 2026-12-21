"""Small local settings that should survive a restart (e.g. the last working camera).

Stored as JSON next to the package (brain/settings.local.json, not committed).
Command line options always win over saved values.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

log = logging.getLogger(__name__)

DEFAULT_PATH = Path(__file__).resolve().parents[1] / "settings.local.json"


class Settings:
    def __init__(self, path: Path = DEFAULT_PATH):
        self.path = path
        self.data: dict[str, Any] = {}
        try:
            self.data = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            pass
        except (OSError, ValueError) as e:
            log.warning("ignoring unreadable settings %s: %s", path, e)

    def get(self, key: str, default: Any = None) -> Any:
        return self.data.get(key, default)

    def update(self, **values: Any) -> None:
        self.data.update(values)
        try:
            self.path.write_text(json.dumps(self.data, indent=2) + "\n", encoding="utf-8")
        except OSError as e:
            log.warning("could not save settings: %s", e)
