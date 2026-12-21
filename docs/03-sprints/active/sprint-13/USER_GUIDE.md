# PPM-13-001 — inspect disabled eligibility

This is an API-only registry extension; the existing History & baselines UI is
unchanged. No forecast screen or promotion switch is introduced. Use only an
authorized disposable test environment for this demonstration. Do not migrate or
seed normal/demo databases from this guide.

1. Sign in as the synthetic Admin in ppm_test, selecting its organization. Use the
   existing history → dataset → run APIs with a clearly labeled synthetic fixture.
2. POST `/api/v1/ml/registry` with that finished run_id, entity `project`, current
   organization/CSRF headers and a new Idempotency-Key. Save the returned registry ID.
3. Inspect the candidate's eligibility. Expect BLOCKED, demo_only and missing
   qualification thresholds, genuine outcome evidence, approval policy and approval.
4. POST `/api/v1/ml/registry/{id}/transitions` with action `evaluate`, exact
   evidence_digest, head_revision, a reason, If-Match=revision and a new key. Expect
   an APPLIED receipt with state rejected and explicit eligibility reasons.
5. Refresh the current revision; request promote or rollback. Expect BLOCKED,
   including models_disabled. Read `/events` for actor/time/reason and prior/current
   versions. Replaying identical input/key returns the same receipt; changing it
   conflicts. No serving or external provider call occurs.
6. Withdraw the source history and refresh. Expect source_unavailable, retained
   audit history and continued blocking. Viewer/PM are denied; another tenant sees
   no record. An unchanged schema 0020 installation receives registry_schema_unavailable.

The synthetic tests exercise positive transition mechanics separately. They are
not a user-accessible enabling option and do not constitute real model evidence.
Missing product/data/evaluation/security decisions are listed in
[ADR 021](../../../architecture/adr/021-disabled-model-eligibility.md).
