"""An index for the comments of a document, built without a lock for writers."""

from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade() -> None:
    with op.get_context().autocommit_block():
        # An attempt that was stopped leaves an invalid index behind.
        op.drop_index("ix_comment_document_id", postgresql_concurrently=True, if_exists=True)
        op.create_index(
            "ix_comment_document_id", "comment", ["document_id"], postgresql_concurrently=True
        )


def downgrade() -> None:
    with op.get_context().autocommit_block():
        op.drop_index("ix_comment_document_id", postgresql_concurrently=True)
