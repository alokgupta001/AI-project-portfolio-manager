"""Release the capstone sources through the ordinary document and worker pipeline."""

import asyncio
import base64
import hashlib
from pathlib import Path


async def seed_evidence(add, command, project):
    private_portfolio = await add("asha", "portfolios", "Internal Operations Portfolio")
    restricted = await add(
        "asha", "projects", "Records Archive", portfolio_id=private_portfolio, currency="INR"
    )
    review = Path(__file__).resolve().parents[1] / "tests/fixtures/capstone-release-review.pdf"
    for project_id, title, filename, source in [
        (project, "Portal release review", "portal-release-review.pdf", review.read_bytes()),
        (restricted, "Archive acceptance note", "archive-note.txt", b"Fictional archive review."),
    ]:
        result = await command(
            "asha",
            "POST",
            "/documents",
            {
                "project_id": project_id,
                "title": title,
                "category": "sprint_report",
                "filename": filename,
                "content_base64": base64.b64encode(source).decode("ascii"),
            },
            key=f"capstone:source:{filename}",
        )
        doc_path = "/documents/" + result["document"]["id"]
        version_id = result["version_id"]
        retried = False
        for _ in range(120):
            doc = await command("asha", "GET", doc_path)
            version = next(v for v in doc["versions"] if v["id"] == version_id)
            if version["sha256"] != hashlib.sha256(source).hexdigest():
                raise RuntimeError(f"Uploaded digest differs for {filename}")
            if version["status"] == "ready":
                break
            if version["status"] not in ("queued", "processing"):
                if retried:
                    raise RuntimeError(f"{filename}: {version['status']} ({version['diagnostic']})")
                await command(
                    "asha",
                    "POST",
                    f"/documents/versions/{version_id}/reprocess",
                    {},
                    doc["revision"],
                    key=f"capstone:reprocess:{version_id}:{doc['revision']}",
                )
                retried = True
            await asyncio.sleep(1)
        else:
            raise RuntimeError(f"Document worker did not release {filename} before timeout")
