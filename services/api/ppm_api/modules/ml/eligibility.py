"""Versioned qualification contract; no provider, runtime switch or serving implementation."""

import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import Field, model_validator

from ppm_api.modules.integrations.ingestion import fingerprint
from ppm_api.modules.ml.schemas import Strict, Target

CONTRACT = "model-eligibility-v1"
State = Literal["candidate", "rejected", "eligible", "promoted", "retired"]
Action = Literal["evaluate", "promote", "rollback", "retire"]


class Threshold(Strict):
    metric: str = Field(min_length=1, max_length=80)
    direction: Literal["at_most", "at_least"]
    value: float


class QualificationPolicy(Strict):
    version: str = Field(min_length=1, max_length=80)
    declared_at: datetime
    target: Target
    entity: Literal["project", "milestone", "sprint", "team"]
    horizon_days: int = Field(ge=1, le=366)
    minimum_train: int = Field(ge=1)
    minimum_validation: int = Field(ge=1)
    minimum_test: int = Field(ge=1)
    thresholds: list[Threshold] = Field(min_length=1, max_length=20)
    baseline_improvement: float = Field(ge=0)
    uncertainty_method: str = Field(min_length=1, max_length=160)
    minimum_coverage: float = Field(gt=0, le=1)
    subgroup_policy: str = Field(min_length=1, max_length=160)
    minimum_cohort: int = Field(ge=5)


class ApprovalPolicy(Strict):
    version: str = Field(min_length=1, max_length=80)
    reviewer_ids: list[UUID] = Field(min_length=1, max_length=100)
    rollback_actor_ids: list[UUID] = Field(min_length=1, max_length=100)
    separate_requester_reviewer: Literal[True] = True


class QualificationEvidence(Strict):
    """Only a future trusted evidence adapter may supply this; HTTP cannot attest it."""

    evaluated_at: datetime
    observed_outcomes_verified: bool
    lawful_use_verified: bool
    split_verified: bool
    counts: dict[str, int]
    metrics: dict[str, float]
    baseline_improvement: float
    uncertainty_method: str
    coverage: float = Field(ge=0, le=1)
    subgroup_policy: str
    subgroup_passed: bool
    minimum_cohort: int = Field(ge=0)
    evidence_hash: str = Field(pattern=r"^[a-f0-9]{64}$")


class EvidenceBinding(Strict):
    contract: Literal["model-eligibility-v1"] = "model-eligibility-v1"
    run_id: UUID
    dataset_id: UUID
    history_id: UUID
    target: Target
    entity: Literal["project", "milestone", "sprint", "team"]
    horizon_days: int = Field(ge=1, le=366)
    units: str
    lineage: Literal["synthetic", "real"]
    source_hash: str
    dataset_hash: str
    card_hash: str
    artifact_hash: str
    code_hash: str
    library_versions: dict[str, str]
    train_schema_hash: str
    serve_schema_hash: str
    source_provenance: dict
    split_policy: dict
    baseline: dict
    metrics: dict
    calibration: dict
    qualification_policy: QualificationPolicy | None = None
    approval_policy: ApprovalPolicy | None = None
    qualification: QualificationEvidence | None = None

    @model_validator(mode="after")
    def aware_dates(self) -> "EvidenceBinding":
        dates = []
        if self.qualification_policy:
            dates.append(self.qualification_policy.declared_at)
        if self.qualification:
            dates.append(self.qualification.evaluated_at)
        if any(d.tzinfo is None for d in dates):
            raise ValueError("Evidence dates require timezone offsets")
        return self


class Approval(Strict):
    evidence_digest: str = Field(pattern=r"^[a-f0-9]{64}$")
    policy_version: str
    reviewer_id: UUID
    approved_at: datetime
    reason: str = Field(min_length=3, max_length=500)


class Eligibility(Strict):
    contract: Literal["model-eligibility-v1"] = "model-eligibility-v1"
    status: Literal["BLOCKED", "ELIGIBLE"]
    reasons: list[str]
    evidence_digest: str
    promotion_enabled: Literal[False] = False
    serving_enabled: Literal[False] = False


def digest(evidence: EvidenceBinding) -> str:
    return fingerprint(evidence.model_dump(mode="json"))


def assess(
    evidence: EvidenceBinding,
    *,
    bound_digest: str,
    requester: UUID,
    approval: Approval | None = None,
    active_reviewers: frozenset[UUID] = frozenset(),
    source_available: bool = True,
    authority_current: bool = True,
    integrity_current: bool = True,
    compatible: bool = True,
    insufficient: bool = False,
) -> Eligibility:
    """Pure fail-closed qualification; ELIGIBLE never enables production controls."""
    reasons = []
    current = digest(evidence)
    hashes = (
        evidence.source_hash,
        evidence.dataset_hash,
        evidence.card_hash,
        evidence.artifact_hash,
        evidence.code_hash,
        evidence.train_schema_hash,
        evidence.serve_schema_hash,
    )
    if (
        not all(re.fullmatch(r"[a-f0-9]{64}", value) for value in hashes)
        or not evidence.library_versions
    ):
        reasons.append("version_evidence_missing")
    if bound_digest != current or not integrity_current:
        reasons.append("evidence_version_mismatch")
    if not source_available:
        reasons.append("source_unavailable")
    if not authority_current:
        reasons.append("authority_revoked")
    if not compatible or evidence.train_schema_hash != evidence.serve_schema_hash:
        reasons.append("incompatible_schema_or_artifact")
    if insufficient:
        reasons.append("insufficient_data")
    if evidence.lineage == "synthetic":
        reasons.append("demo_only")
    policy, observed, review_policy = (
        evidence.qualification_policy,
        evidence.qualification,
        evidence.approval_policy,
    )
    if policy is None:
        reasons.append("qualification_thresholds_missing")
    if observed is None:
        reasons.extend(["genuine_outcome_evidence_missing", "research_only"])
    if review_policy is None:
        reasons.append("approval_policy_missing")
    if observed:
        if not observed.observed_outcomes_verified:
            reasons.append("genuine_outcome_evidence_missing")
        if not observed.lawful_use_verified:
            reasons.append("lawful_use_unverified")
        if not observed.split_verified:
            reasons.append("leakage_or_split_failure")
    if policy and observed:
        if (policy.target, policy.entity, policy.horizon_days) != (
            evidence.target,
            evidence.entity,
            evidence.horizon_days,
        ):
            reasons.append("target_policy_mismatch")
        if policy.declared_at >= observed.evaluated_at:
            reasons.append("thresholds_not_preregistered")
        if any(
            observed.counts.get(s, 0) < getattr(policy, "minimum_" + s)
            for s in ("train", "validation", "test")
        ):
            reasons.append("sample_adequacy_failed")
        for threshold in policy.thresholds:
            value = observed.metrics.get(threshold.metric)
            if value is None:
                reasons.append("metric_evidence_missing")
            elif (threshold.direction == "at_most" and value > threshold.value) or (
                threshold.direction == "at_least" and value < threshold.value
            ):
                reasons.append("qualification_threshold_failed")
        if observed.baseline_improvement < policy.baseline_improvement:
            reasons.append("baseline_comparison_failed")
        if (
            observed.uncertainty_method != policy.uncertainty_method
            or observed.coverage < policy.minimum_coverage
        ):
            reasons.append("uncertainty_evidence_failed")
        if (
            not observed.subgroup_passed
            or observed.subgroup_policy != policy.subgroup_policy
            or observed.minimum_cohort < policy.minimum_cohort
        ):
            reasons.append("subgroup_privacy_failed")
    if approval is None:
        reasons.append("human_approval_missing")
    elif (
        approval.evidence_digest != current
        or review_policy is None
        or approval.policy_version != review_policy.version
    ):
        reasons.append("stale_approval")
    elif (
        approval.reviewer_id == requester
        or approval.reviewer_id not in review_policy.reviewer_ids
        or approval.reviewer_id not in active_reviewers
    ):
        reasons.append("reviewer_authority_invalid")
    elif (
        approval.approved_at.tzinfo is None
        or observed is None
        or approval.approved_at < observed.evaluated_at
    ):
        reasons.append("approval_time_invalid")
    reasons = list(dict.fromkeys(reasons))
    return Eligibility(
        status="BLOCKED" if reasons else "ELIGIBLE", reasons=reasons, evidence_digest=current
    )


def transition(state: State, action: Action, decision: Eligibility) -> State:
    """State machine only. Runtime controls independently remain disabled."""
    if action == "retire":
        return "retired"
    if state == "retired" and action != "rollback":
        raise ValueError("retired_version_requires_rollback")
    if action == "evaluate":
        if state == "promoted":
            raise ValueError("promoted_version_requires_retirement")
        return "eligible" if decision.status == "ELIGIBLE" else "rejected"
    if decision.status != "ELIGIBLE":
        raise ValueError("eligibility_blocked")
    if action == "promote" and state != "eligible":
        raise ValueError("promotion_requires_eligible")
    if action == "rollback" and state != "retired":
        raise ValueError("rollback_requires_retired")
    return "promoted"


class RegistryView(Strict):
    id: UUID
    project_id: UUID
    run_id: UUID
    state: State
    revision: int
    head_revision: int
    current_id: UUID | None
    evidence: EvidenceBinding
    eligibility: Eligibility
    created_at: datetime


class TransitionResult(Strict):
    event_id: UUID
    registry_id: UUID
    status: Literal["APPLIED", "BLOCKED"]
    action: Action
    state: State
    revision: int
    head_revision: int
    prior_id: UUID | None
    current_id: UUID | None
    evidence_digest: str
    reasons: list[str]
    actor_id: UUID
    occurred_at: datetime
    reason: str
