"""Load Gnomon Score weights and band limits.

Defaults live in config/scoring.defaults.json. A deployment can override
them by setting GNOMON_SCORING_FILE to another JSON file with the same shape.
"""

import json
import os
from pathlib import Path

_DEFAULT_PATH = Path(__file__).resolve().parents[1] / "config" / "scoring.defaults.json"


def load_scoring():
    path = Path(os.environ.get("GNOMON_SCORING_FILE", _DEFAULT_PATH))
    with path.open() as handle:
        return json.load(handle)
