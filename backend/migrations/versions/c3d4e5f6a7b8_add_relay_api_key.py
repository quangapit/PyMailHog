"""add encrypted relay api key

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-12-08 09:00:00.000000
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = 'c3d4e5f6a7b8'
down_revision = 'b2c3d4e5f6a7'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('relay_configs', sa.Column('api_key_enc', sa.Text(), nullable=False, server_default=''))


def downgrade() -> None:
    op.drop_column('relay_configs', 'api_key_enc')
