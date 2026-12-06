"""Run the existing delay research lab through its durable capstone worker."""

import asyncio
import json
import os
from uuid import uuid4

import httpx
from ppm_api.config import load_settings
from ppm_api.main import create_app
from sqlalchemy.engine import make_url


async def experiment():
    settings = load_settings()
    if (
        os.environ.get("PPM_CAPSTONE") != "1"
        or settings.app_env != "test"
        or make_url(settings.database_url.get_secret_value()).database != "ppm_test"
    ):
        raise SystemExit("This experiment requires the disposable capstone service.")
    private = settings.storage_root / "__walkthrough__"
    credentials = json.loads((private / "credentials.json").read_text())
    person = credentials["people"]["asha"]
    project = json.loads((private / "manifest.json").read_text())[
        "projects:Customer Onboarding Portal"
    ]
    app = create_app(settings)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="https://capstone.local"
        ) as client,
    ):

        async def request(method, path, body=None, key=None):
            headers = {"idempotency-key": key} if key else {}
            response = await client.request(method, "/api/v1" + path, json=body, headers=headers)
            if not response.is_success:
                raise RuntimeError(f"{method} {path} returned HTTP {response.status_code}")
            return response.json()

        await request("GET", "/auth/csrf")
        client.headers.update(
            {
                "origin": settings.web_origin,
                "x-csrf-token": client.cookies["ppm_csrf"],
                "x-organization-id": credentials["organization_id"],
            }
        )
        await request(
            "POST", "/auth/login", {"email": person["email"], "password": person["password"]}
        )
        try:
            example = await request("GET", f"/ml/template?project_id={project}&target=delay")
            history = await request(
                "POST", "/ml/histories", example["history"], "capstone-delay-history-v1"
            )
            dataset = await request(
                "POST",
                "/ml/datasets",
                example["dataset"] | {"history_id": history["id"]},
                "capstone-delay-cohort-v1",
            )
            run = await request(
                "POST",
                "/ml/runs",
                {"dataset_id": dataset["id"], "comparison": "ridge"},
                str(uuid4()),
            )
            for _ in range(90):
                run = await request("GET", f"/ml/runs/{run['id']}")
                if run["status"] not in ("queued", "running"):
                    break
                await asyncio.sleep(1)
            if run["status"] != "succeeded":
                raise RuntimeError(f"Offline evaluation status: {run['status']}")
            output = await request("GET", f"/ml/runs/{run['id']}/artifacts")
            (private / "delay-experiment.json").write_text(
                json.dumps(output, indent=2, sort_keys=True) + "\n", encoding="utf-8"
            )
        finally:
            await request("POST", "/auth/logout", {})


if __name__ == "__main__":
    asyncio.run(experiment())
