"""Operator-only mailbox reader. Output contains single-use account credentials."""

import argparse
import json
from datetime import UTC, datetime

from ppm_api.config import load_settings

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--email", required=True)
parser.add_argument("--kind", choices=["register", "activate", "invite", "reset"])
parser.add_argument("--latest", action="store_true", help="Show only the newest unexpired message")
args = parser.parse_args()
folder = load_settings().storage_root / "__identity_mailbox__"
for path in sorted(folder.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=args.latest):
    message = json.loads(path.read_text(encoding="utf-8"))
    if message["to"] == args.email.lower() and (not args.kind or message["kind"] == args.kind):
        if args.latest and datetime.fromisoformat(message["expires_at"]) <= datetime.now(UTC):
            continue
        print(json.dumps(message, indent=2))
        if args.latest:
            break
else:
    if args.latest:
        raise SystemExit("No unexpired local message. Check the email and request a new link.")
