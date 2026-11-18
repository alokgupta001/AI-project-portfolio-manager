"""Inference history and ground-truth feedback for drift monitoring."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0022_inference_feedback"
down_revision = "0021_model_registry"
branch_labels = None
depends_on = None
metadata = sa.MetaData()


def tenant_table(name, *columns):
    return sa.Table(
        name,
        metadata,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("organization_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"]),
        sa.UniqueConstraint("organization_id", "id"),
        *columns,
    )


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


def _rls_clause(name: str) -> str:
    return (
        "organization_id=NULLIF(current_setting('ppm.organization_id',true),'')::uuid"
        " AND current_setting('ppm.role',true) IN ('Admin','Project Manager')"
        " AND EXISTS (SELECT 1 FROM memberships m JOIN identity_users u ON u.id=m.user_id"
        " WHERE m.organization_id=" + name + ".organization_id"
        " AND m.user_id=NULLIF(current_setting('ppm.user_id',true),'')::uuid"
        " AND m.active AND m.role IN ('Admin','Project Manager') AND u.active AND u.verified)"
        " AND EXISTS (SELECT 1 FROM ppm_projects p WHERE p.id=" + name + ".project_id"
        " AND p.organization_id=" + name + ".organization_id AND NOT p.archived)"
    )


def upgrade() -> None:
    metadata.reflect(
        op.get_bind(),
        only=["organizations", "memberships", "ppm_projects", "ml_registry"],
    )
    metadata.create_all(op.get_bind(), tables=[inferences, ground_truth])
    for table in (inferences, ground_truth):
        name = table.name
        clause = _rls_clause(name)
        op.execute(f"ALTER TABLE {name} ENABLE ROW LEVEL SECURITY")
        op.execute(f"GRANT SELECT,INSERT ON {name} TO ppm_app")
        op.execute(f"CREATE POLICY inference_read ON {name} FOR SELECT TO ppm_app USING ({clause})")
        op.execute(
            f"CREATE POLICY inference_insert ON {name} FOR INSERT TO ppm_app WITH CHECK ({clause})"
        )


def downgrade() -> None:
    for name in ("ml_ground_truth", "ml_inferences"):
        op.drop_table(name)
