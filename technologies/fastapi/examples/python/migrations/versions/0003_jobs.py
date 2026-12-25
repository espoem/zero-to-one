"""A table with jobs."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"


def upgrade() -> None:
    op.create_table(
        "job",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("key", sa.String, nullable=False, unique=True),
        sa.Column(
            "document_id",
            sa.Integer,
            sa.ForeignKey("document.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("state", sa.String, nullable=False, server_default="open"),
        sa.Column("attempt", sa.Integer, nullable=False, server_default="0"),
        sa.Column(
            "free_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("result", sa.String),
    )
    op.create_index("ix_job_open", "job", ["free_at"], postgresql_where=sa.text("state = 'open'"))


def downgrade() -> None:
    op.drop_table("job")
