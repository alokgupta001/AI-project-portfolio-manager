import { readFileSync } from "node:fs";
import { completeGuides, expect, test } from "./test";

test("A04 and A07: citation metadata failure settles loading and focused completed runs clear revoked excerpts", async ({
  page,
}) => {
  test.setTimeout(120000);
  const fixturePath = process.env.PPM_IDENTITY_FIXTURE;
  test.skip(!fixturePath, "Use the isolated identity browser runner");
  const fixture = JSON.parse(readFileSync(fixturePath!, "utf8"));

  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(fixture.email);
  await page.getByLabel("Password", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(fixture.admin_org);
  await completeGuides(page.context());
  await page.waitForTimeout(300);

  const me = await page.evaluate(async () =>
    (await fetch("/api/v1/auth/me")).json(),
  );
  const orgId: string = me.organization_id;
  const projectId = "11111111-1111-4111-8111-000000000099";

  // A04: metadata failure on Inspect cited version must not strand preview loading.
  const docId = "aaaaaaaa-1111-4111-8111-000000000001";
  const verId = "bbbbbbbb-1111-4111-8111-000000000001";
  const chunkId = "cccccccc-1111-4111-8111-000000000001";
  const fakeDoc = {
    id: docId,
    organization_id: orgId,
    project_id: projectId,
    title: "Audit Citation Doc",
    category: "SRS",
    revision: 1,
    deleted_at: null,
    legal_hold: false,
    retain_until: "2030-01-01T00:00:00Z",
    can_manage: true,
    policy: null,
    versions: [
      {
        id: verId,
        document_id: docId,
        number: 1,
        filename: "audit.txt",
        status: "ready",
        sha256: "0".repeat(64),
        size: 100,
        parser_version: "text-v1",
        scanner: "clamav",
        diagnostic: "",
        created_at: "2026-12-01T00:00:00Z",
      },
    ],
  };
  let docCalls = 0;
  let releasePreview: (() => void) | null = null;
  await page.route("**/api/v1/documents**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/api/v1/documents") {
      return route.fulfill({ json: { items: [fakeDoc], total: 1 } });
    }
    if (pathname === `/api/v1/documents/citations/${chunkId}`) {
      return route.fulfill({
        json: {
          id: chunkId,
          document_id: docId,
          version_id: verId,
          location: "Page 1",
          text: "Synthetic cited excerpt for A04 regression.",
          method: "text",
          confidence: 1,
          ordinal: 0,
          start_offset: 0,
          end_offset: 43,
        },
      });
    }
    if (pathname === `/api/v1/documents/${docId}`) {
      docCalls += 1;
      if (docCalls === 1) return route.fulfill({ json: fakeDoc });
      return route.fulfill({
        status: 500,
        json: { detail: "Simulated metadata failure" },
      });
    }
    if (pathname === `/api/v1/documents/versions/${verId}/preview`) {
      await new Promise<void>((resolve) => {
        releasePreview = resolve;
      });
      return route.fulfill({
        json: [
          {
            id: chunkId,
            location: "Page 1",
            text: "Preview text settles cleanly.",
            method: "text",
            confidence: 1,
            ordinal: 0,
          },
        ],
      });
    }
    if (pathname.endsWith("/assessment-links")) {
      return route.fulfill({ json: [] });
    }
    return route.fulfill({ json: { items: [], total: 0 } });
  });

  await page.goto(
    `/documents?project=${projectId}&citation=${chunkId}&document=${docId}`,
  );
  await expect(
    page.getByRole("button", { name: "Inspect cited version", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /Audit Citation Doc/ })
    .first()
    .click();
  await expect(page.getByText("Loading version preview…")).toBeVisible();
  await page
    .getByRole("button", { name: "Inspect cited version", exact: true })
    .click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  expect(releasePreview).not.toBeNull();
  releasePreview!();
  await expect(page.getByText("Loading version preview…")).toHaveCount(0);
  await expect(page.getByText("Preview text settles cleanly.")).toBeVisible();
  await page.unroute("**/api/v1/documents**");

  // A07: succeeded run revalidates periodically while focused and clears revoked excerpts.
  const runId = "dddddddd-1111-4111-8111-000000000001";
  let detailCalls = 0;
  const makeAnalysis = (revoked: boolean) => ({
    run: {
      id: runId,
      organization_id: orgId,
      project_id: projectId,
      status: "succeeded",
      question: "Synthetic A07 revocation check",
      goal: "Synthetic A07 revocation check",
      requested_by: me.user_id ?? "00000000-0000-4000-8000-000000000001",
      created_at: "2026-12-20T00:00:00Z",
      updated_at: "2026-12-20T00:05:00Z",
      revision: 1,
      selected_agents: ["risk"],
      analysis_mode: "metrics",
      provider_status: "disabled",
      model_calls: 0,
      error: null,
    },
    agents: [
      { agent: "risk", status: "succeeded", reason: null, latency_ms: 10 },
    ],
    analysis_mode: "metrics",
    assessment_id: null,
    assessment_revision: null,
    blocked_reason: null,
    briefing: [],
    can_cancel: false,
    can_review: true,
    capability_details: [],
    evidence: revoked
      ? []
      : [
          {
            source: "doc:synthetic-a07",
            version: "1",
            location: "Page 1",
            sha256: "0".repeat(64),
            text: "REVOKED-EXCERPT-GUARD-TOKEN",
          },
        ],
    findings: [
      {
        key: "f1",
        kind: "risk",
        title: "Synthetic finding A07",
        improvement: "Review synthetic evidence.",
        severity: "high",
        signal: "adverse",
        epistemic: "deterministic",
        available: !revoked,
        agents: ["risk"],
        basis: [],
        confidence: null,
        conflicts: [],
        discrepancy: false,
        predicate: null,
        review_revision: 0,
        reviews: [],
        semantic_status: "not_assessed",
        spans: revoked
          ? []
          : [{ source: "doc:synthetic-a07", start: 0, end: 27 }],
      },
    ],
    framework_version_id: null,
    guided_review: null,
    limitations: [],
    missing_agents: [],
    model_quality: "UNVERIFIED/BLOCKED",
    prompt_version: "specialists-rubric-v1",
    route_summary: [],
    rule_version: "specialist-support-v1",
    runtime_version: "v2",
    semantic_status: "UNVERIFIED/BLOCKED",
    source_snapshot_sha256: "0".repeat(64),
    stages: [],
    suggestions: [],
    task_summary: [],
    validation_summary: {},
  });
  await page.route("**/api/v1/agents**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/api/v1/agents/definitions") {
      return route.fulfill({ json: [] });
    }
    if (pathname === "/api/v1/agents/runs") {
      return route.fulfill({
        json: [
          {
            run: makeAnalysis(false).run,
            semantic_status: "UNVERIFIED/BLOCKED",
          },
        ],
      });
    }
    if (pathname === `/api/v1/agents/runs/${runId}`) {
      detailCalls += 1;
      return route.fulfill({ json: makeAnalysis(detailCalls >= 2) });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/agents");
  await page
    .getByRole("button", { name: `Open run ${runId.slice(0, 8)}` })
    .click();
  await page.getByRole("button", { name: /Synthetic finding A07/i }).click();
  await expect(page.getByText("REVOKED-EXCERPT-GUARD-TOKEN")).toBeVisible();
  // Without dispatching window.focus, the bounded interval clears the revoked excerpt.
  await expect(page.getByText("REVOKED-EXCERPT-GUARD-TOKEN")).toHaveCount(0, {
    timeout: 10000,
  });
  expect(detailCalls).toBeGreaterThanOrEqual(2);
  await page.unroute("**/api/v1/agents**");
});

test("A02 and A03d: project forecast control targets current project and timeline headers do not wrap mid-word", async ({
  page,
}) => {
  test.setTimeout(120000);
  const fixturePath = process.env.PPM_IDENTITY_FIXTURE;
  test.skip(!fixturePath, "Use the isolated identity browser runner");
  const fixture = JSON.parse(readFileSync(fixturePath!, "utf8"));

  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(fixture.email);
  await page.getByLabel("Password", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Organization", exact: true })
    .selectOption(fixture.admin_org);
  await completeGuides(page.context());
  await page.waitForTimeout(300);

  const me = await page.evaluate(async () =>
    (await fetch("/api/v1/auth/me")).json(),
  );
  const projects = await page.evaluate(async (oid: string) => {
    const r = await fetch("/api/v1/delivery/projects?limit=10", {
      headers: { "x-organization-id": oid },
    });
    return r.json();
  }, me.organization_id);
  const picked = await page.evaluate(
    async ({ oid, items }: { oid: string; items: { id: string }[] }) => {
      for (const item of items) {
        const r = await fetch(
          `/api/v1/delivery/milestones?project_id=${encodeURIComponent(item.id)}&limit=5`,
          { headers: { "x-organization-id": oid } },
        );
        const data = await r.json().catch(() => ({ items: [] }));
        if ((data.items?.length ?? 0) > 0) {
          return { project: item, hasMilestones: true };
        }
      }
      return { project: items[0] ?? null, hasMilestones: false };
    },
    { oid: me.organization_id, items: projects.items ?? [] },
  );
  const project = picked.project;
  test.skip(!project, "No project available in fixture org");

  await page.goto(`/projects/${project.id}`);
  const link = page.getByRole("link", { name: "Project forecasts" });
  await expect(link).toHaveAttribute(
    "href",
    `/projects/${project.id}/forecasts`,
  );

  if (picked.hasMilestones) {
    const timeline = page.locator(".project-timeline-table");
    await expect(timeline).toBeVisible();
    const wraps = await page.evaluate(() => {
      const cells = Array.from(
        document.querySelectorAll(
          ".project-timeline-table :is(th, td):not(:first-child)",
        ),
      );
      return cells.map((el) => getComputedStyle(el).whiteSpace);
    });
    expect(wraps.length).toBeGreaterThan(0);
    expect(wraps.every((v) => v === "nowrap")).toBe(true);
  }

  await link.click();
  await expect(page).toHaveURL(
    new RegExp(`/projects/${project.id}/forecasts$`),
  );
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/projects/${project.id}$`));
});
