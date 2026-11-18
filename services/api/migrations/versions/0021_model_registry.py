"""Disabled model eligibility registry; immutable evidence and append-only transition audit."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0021_model_registry"
down_revision = "0020_guided_cloud_timeout"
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


def upgrade():
    metadata.reflect(
        op.get_bind(), only=["organizations", "memberships", "ppm_projects", "ml_runs"]
    )
    metadata.create_all(op.get_bind(), tables=[registry, registry_heads, registry_events])
    for table in (registry, registry_heads, registry_events):
        name = table.name
        clause = (
            """organization_id=NULLIF(current_setting('ppm.organization_id',true),'')::uuid
            AND current_setting('ppm.role',true)='Admin'
            AND EXISTS (SELECT 1 FROM memberships m JOIN identity_users u ON u.id=m.user_id
                WHERE m.organization_id="""
            + name
            + """.organization_id
                AND m.user_id=NULLIF(current_setting('ppm.user_id',true),'')::uuid
                AND m.active AND m.role='Admin' AND u.active AND u.verified)
            AND EXISTS (SELECT 1 FROM ppm_projects p WHERE p.id="""
            + name
            + """.project_id
                AND p.organization_id="""
            + name
            + ".organization_id AND NOT p.archived)"
        )
        op.execute(f"ALTER TABLE {name} ENABLE ROW LEVEL SECURITY")
        op.execute(f"GRANT SELECT,INSERT ON {name} TO ppm_app")
        op.execute(f"CREATE POLICY registry_read ON {name} FOR SELECT TO ppm_app USING ({clause})")
        op.execute(
            f"CREATE POLICY registry_insert ON {name} FOR INSERT TO ppm_app WITH CHECK ({clause})"
        )
        if table is not registry_events:
            columns = "state,revision" if table is registry else "current_id,revision"
            op.execute(f"GRANT UPDATE ({columns}) ON {name} TO ppm_app")
            op.execute(
                f"CREATE POLICY registry_update ON {name} FOR UPDATE TO ppm_app "
                f"USING ({clause}) WITH CHECK ({clause})"
            )


def downgrade():
    for name in ("ml_registry_events", "ml_registry_heads", "ml_registry"):
        op.drop_table(name)
