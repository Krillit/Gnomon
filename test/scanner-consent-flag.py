"""The fake CMP is absent unless --simulate-consent is on.

Run: python3 test/scanner-consent-flag.py
"""
import os
import subprocess
import sys
import types
from pathlib import Path

# The flag check does not need a database. Stub the imports the scanner loads at startup.
os.environ.setdefault("DATABASE_URL", "postgresql://user:pass@localhost:5432/gnomon")
psycopg2 = types.ModuleType("psycopg2")
extras = types.ModuleType("psycopg2.extras")
extras.execute_values = lambda *args, **kwargs: None
psycopg2.extras = extras
sys.modules["psycopg2"] = psycopg2
sys.modules["psycopg2.extras"] = extras
dotenv = types.ModuleType("dotenv")
dotenv.load_dotenv = lambda *args, **kwargs: False
sys.modules["dotenv"] = dotenv

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scanner"))
import scanner_v2

captured = {}


def fake_run(args, input=None, **kwargs):
    captured["script"] = input

    class Result:
        stdout = ""
        stderr = ""

    return Result()


subprocess.run = fake_run

scanner_v2.harness_scan("https://example.com/path", simulate_consent=False)
off = captured["script"]
compile(off, "<off>", "exec")
for marker in ("euconsent-v2", "__tcfapi", "OptanonConsent", "didomi_token", "onetrust-accept-btn-handler"):
    if marker in off:
        raise SystemExit("fake CMP marker present while the flag is off: " + marker)

scanner_v2.harness_scan("https://example.com/path", simulate_consent=True)
on = captured["script"]
compile(on, "<on>", "exec")
for marker in ("euconsent-v2", "__tcfapi", "OptanonConsent", "onetrust-accept-btn-handler"):
    if marker not in on:
        raise SystemExit("fake CMP marker missing while the flag is on: " + marker)

print("ok scanner consent flag")
