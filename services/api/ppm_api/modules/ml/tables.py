"""Tenant scoped connector authority, conflict review and immutable ML lineage."""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from ppm_api.shared.table_base import tenant_table


def project_table(name: str, *columns: sa.Column | sa.Constraint) -> sa.Table:
    """All lineage stays within its owning project and tenant."""
    return tenant_table(
        name,
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["organization_id", "project_id"], ["ppm_projects.organization_id", "ppm_projects.id"]
        ),
        sa.UniqueConstraint("organization_id", "project_id", "id"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        *columns,
    )


histories = project_table(
    "ml_histories",
    sa.Column("name", sa.String(160), nullable=False),
    sa.Column("version", sa.Integer(), nullable=False),
    sa.UniqueConstraint("organization_id", "project_id", "name", "version"),
    sa.Column("digest", sa.String(64), nullable=False),
    sa.Column("manifest", JSONB(), nullable=False),
    sa.Column("records", JSONB(), nullable=False),
    sa.Column("withdrawn", sa.Boolean(), nullable=False),
)
datasets = project_table(
    "ml_datasets",
    sa.Column("history_id", sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(
        ["organization_id", "project_id", "history_id"],
        ["ml_histories.organization_id", "ml_histories.project_id", "ml_histories.id"],
    ),
    sa.Column("digest", sa.String(64), nullable=False),
    sa.Column("manifest", JSONB(), nullable=False),
    sa.Column("records", JSONB(), nullable=False),
)
runs = project_table(
    "ml_runs",
    sa.Column("dataset_id", sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(
        ["organization_id", "project_id", "dataset_id"],
        ["ml_datasets.organization_id", "ml_datasets.project_id", "ml_datasets.id"],
    ),
    sa.Column("actor_id", sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(
        ["organization_id", "actor_id"], ["memberships.organization_id", "memberships.user_id"]
    ),
    sa.Column("status", sa.String(32), nullable=False),
    sa.Column("card", JSONB(), nullable=False),
    sa.Column("artifacts", JSONB(), nullable=False),
)
TABLES = (histories, datasets, runs)


# Evidence snapshots are immutable. Only state/revision may be updated by the app role.
registry = project_table(
    "ml_registry",
    sa.Column("run_id", sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(
        ["organization_id", "project_id", "run_id"],
        ["ml_runs.organization_id", "ml_runs.project_id", "ml_runs.id"],
    ),
    sa.Column("request_hash", sa.String(64), nullable=False),
    sa.Column("slot", sa.String(64), nullable=False),
    sa.Column("evidence", JSONB(), nullable=False),
    sa.Column("evidence_digest", sa.String(64), nullable=False),
    sa.Column("state", sa.String(16), nullable=False),
    sa.Column("revision", sa.Integer(), nullable=False),
    sa.CheckConstraint(
        "state IN ('candidate','rejected','eligible','promoted','retired')",
        name="ck_ml_registry_state",
    ),
    sa.CheckConstraint("revision > 0", name="ck_ml_registry_revision"),
)
sa.Index(
    "uq_ml_registry_promoted",
    registry.c.organization_id,
    registry.c.project_id,
    registry.c.slot,
    unique=True,
    postgresql_where=registry.c.state == "promoted",
)
registry_heads = project_table(
    "ml_registry_heads",
    sa.Column("slot", sa.String(64), nullable=False),
    sa.Column("current_id", sa.Uuid(), nullable=True),
    sa.ForeignKeyConstraint(
        ["organization_id", "project_id", "current_id"],
        ["ml_registry.organization_id", "ml_registry.project_id", "ml_registry.id"],
    ),
    sa.UniqueConstraint("organization_id", "project_id", "slot"),
    sa.Column("revision", sa.Integer(), nullable=False),
    sa.CheckConstraint("revision >= 0", name="ck_ml_head_revision"),
)
registry_events = project_table(
    "ml_registry_events",
    sa.Column("registry_id", sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(
        ["organization_id", "project_id", "registry_id"],
        ["ml_registry.organization_id", "ml_registry.project_id", "ml_registry.id"],
    ),
    sa.Column("actor_id", sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(
        ["organization_id", "actor_id"], ["memberships.organization_id", "memberships.user_id"]
    ),
    sa.Column("request_hash", sa.String(64), nullable=False),
    sa.Column("action", sa.String(16), nullable=False),
    sa.Column("reason", sa.String(500), nullable=False),
    sa.Column("result", JSONB(), nullable=False),
)
inferences = project_table(
    "ml_inferences",
    sa.Column("registry_id", sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(
        ["organization_id", "project_id", "registry_id"],
        ["ml_registry.organization_id", "ml_registry.project_id", "ml_registry.id"],
    ),
    sa.Column("actor_id", sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(
        ["organization_id", "actor_id"], ["memberships.organization_id", "memberships.user_id"]
    ),
    sa.Column("input_features", JSONB(), nullable=False),
    sa.Column("predicted_value", sa.Numeric(12, 4), nullable=False),
    sa.Column("prediction_interval_lower", sa.Numeric(12, 4), nullable=True),
    sa.Column("prediction_interval_upper", sa.Numeric(12, 4), nullable=True),
    sa.Column("confidence_score", sa.Numeric(5, 4), nullable=True),
)
ground_truth = project_table(
    "ml_ground_truth",
    sa.Column("inference_id", sa.Uuid(), nullable=True),
    sa.ForeignKeyConstraint(
        ["organization_id", "project_id", "inference_id"],
        ["ml_inferences.organization_id", "ml_inferences.project_id", "ml_inferences.id"],
    ),
    sa.Column("metric_name", sa.String(64), nullable=False),
    sa.Column("actual_value", sa.Numeric(12, 4), nullable=False),
    sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
)
