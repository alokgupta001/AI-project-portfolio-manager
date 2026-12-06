"""Operate the disposable, loopback-only capstone stack from any directory."""

import argparse
import json
import os
import secrets
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PRIVATE = ROOT / "artifacts/local/capstone"
WEB = "http://localhost:3107"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    for action in (
        "up",
        "offline-up",
        "chat-up",
        "build",
        "offline-stop",
        "verify",
        "stop",
        "status",
        "experiment",
        "model",
    ):
        actions.add_parser(action)
    mailbox = actions.add_parser("mailbox", help="Read the latest private account link")
    mailbox.add_argument("--email", required=True)
    mailbox.add_argument("--kind", choices=("reset", "register"), default="reset")
    args = parser.parse_args()
    PRIVATE.mkdir(parents=True, exist_ok=True, mode=0o700)
    env_file = PRIVATE / "stack.env"
    if not env_file.exists():
        keys = ("PPM_POSTGRES_PASSWORD", "PPM_OWNER_PASSWORD", "PPM_APP_PASSWORD", "PPM_JWT_SECRET")
        with open(env_file, "x", opener=lambda path, flags: os.open(path, flags, 0o600)) as file:
            for key in keys:
                file.write(f"{key}={secrets.token_hex(32)}\n")

    # A parent shell's local/demo connection or override must never select capstone services.
    env = {k: v for k, v in os.environ.items() if not k.startswith(("COMPOSE_", "PPM_"))}
    env.update(
        PPM_WEB_ORIGIN=WEB, PPM_WEB_URL=WEB, PPM_CAPSTONE="1", PPM_CAPSTONE_PYTHON=sys.executable
    )
    if args.action == "chat-up":
        digest = os.environ.get("PPM_CAPSTONE_CHAT_DIGEST", "")
        if len(digest) != 64 or any(c not in "0123456789abcdef" for c in digest):
            parser.error("Set PPM_CAPSTONE_CHAT_DIGEST to the installed local model's SHA-256.")
        env.update(
            PPM_CAPSTONE_CHAT_ENABLED="true",
            PPM_CAPSTONE_CHAT_DIGEST=digest,
            PPM_CAPSTONE_CHAT_MODEL=os.environ.get("PPM_CAPSTONE_CHAT_MODEL", "qwen3:4b"),
        )
    compose = ["docker", "compose", "--env-file", str(env_file), "-p", "enterprise-ppm-capstone"]
    for file in (
        "compose.yaml",
        "compose.documents.yaml",
        "compose.identity-test.yaml",
        "compose.capstone.yaml",
    ):
        compose.extend(["-f", file])
    offline = compose.copy()
    offline[offline.index("-p") + 1] = "enterprise-ppm-capstone-offline"
    offline.extend(["-f", "compose.capstone-offline.yaml"])
    chat_profile = [*offline, "--profile", "chat"]

    def run(args, **kwargs):
        return subprocess.run(args, cwd=ROOT, env=env, check=True, **kwargs)

    if args.action == "stop":
        run([*chat_profile, "stop"])
        run([*compose, "stop"])
        return
    if args.action == "offline-stop":
        run([*chat_profile, "stop"])
        return
    if args.action == "build":
        run([*compose, "build", "migrate", "web"])
        return
    if args.action in {"offline-up", "chat-up"}:
        if not (PRIVATE / "delay-experiment.json").is_file():
            raise SystemExit(
                "Prepare the saved delay experiment with the normal capstone stack first."
            )
        run([*compose, "stop"])
        if args.action == "offline-up":
            run([*chat_profile, "stop", "ollama"])
        selected = chat_profile if args.action == "chat-up" else offline
        run([*selected, "up", "-d", "--no-build", "--pull", "never", "--wait"])
        print(f"Offline capstone entry: {WEB}/portfolios")
        return
    if args.action == "mailbox":
        # Both profiles share the private mailbox. Use the API that is serving port 3107.
        profile = (
            offline
            if run(
                [*offline, "ps", "--status", "running", "-q", "api"], stdout=subprocess.PIPE
            ).stdout.strip()
            else compose
        )
        run(
            [
                *profile,
                "exec",
                "-T",
                "api",
                "python",
                "scripts/local_mailbox.py",
                "--email",
                args.email,
                "--kind",
                args.kind,
                "--latest",
            ]
        )
        return
    if args.action == "status":
        profile = (
            offline
            if run(
                [*offline, "ps", "--status", "running", "-q", "api"], stdout=subprocess.PIPE
            ).stdout.strip()
            else compose
        )
        run([*profile, "ps", "--all"])
        run(
            [
                *profile,
                "exec",
                "-T",
                "worker",
                "python",
                "-c",
                "from ppm_worker.app import database_checkpoint; "
                "database_checkpoint.delay().get(timeout=15); "
                "print('Celery executed the capstone database checkpoint.')",
            ]
        )
        return
    if args.action == "verify":
        run(
            [
                "node",
                "node_modules/@playwright/test/cli.js",
                "test",
                "capstone.spec.ts",
                "capstone-recovery.spec.ts",
                "capstone-inspection.spec.ts",
                "capstone-northstar.spec.ts",
                "capstone-live.spec.ts",
            ]
        )
        return
    if args.action == "model":
        run(
            [
                *compose,
                "run",
                "--rm",
                "--no-deps",
                "-T",
                "migrate",
                "python",
                "scripts/train_milestone_model.py",
                "--output",
                "/tmp/milestone-model.json",
            ]
        )
        return
    if args.action == "experiment":
        run(
            [
                *compose,
                "run",
                "--rm",
                "--no-deps",
                "-T",
                "migrate",
                "python",
                "scripts/capstone_experiment.py",
            ]
        )
        raw = run(
            [
                *compose,
                "exec",
                "-T",
                "api",
                "cat",
                "/var/ppm/objects/__walkthrough__/delay-experiment.json",
            ],
            stdout=subprocess.PIPE,
        ).stdout
        result = json.loads(raw)
        report = PRIVATE / "delay-experiment.json"
        report.write_bytes(raw)
        print(f"Metrics and model card: {report}")
        print(f"Research run: {WEB}/ml?run={result['run_id']}")
        return
    # Shared backend image has identical build inputs for API, worker and migration.
    run([*chat_profile, "stop"])
    run([*compose, "build", "migrate", "web"])
    run([*compose, "up", "-d", "--no-build", "--wait"])
    run(
        [
            *compose,
            "run",
            "--rm",
            "--no-deps",
            "-T",
            "migrate",
            "flock",
            "/var/ppm/objects/.capstone-seed.lock",
            "python",
            "scripts/seed_walkthrough.py",
            "--capstone",
        ]
    )
    # Copy only the synthetic sign-ins and manifest from this project's object volume.
    for name in ("credentials.json", "manifest.json"):
        raw = run(
            [*compose, "exec", "-T", "api", "cat", f"/var/ppm/objects/__walkthrough__/{name}"],
            stdout=subprocess.PIPE,
        ).stdout
        json.loads(raw)
        target = PRIVATE / name
        with open(target, "wb", opener=lambda path, flags: os.open(path, flags, 0o600)) as file:
            file.write(raw)
    print(f"Capstone entry: {WEB}/portfolios\nWalkthrough sign-ins: {PRIVATE / 'credentials.json'}")


if __name__ == "__main__":
    main()
