"""add http email provider

Revision ID: b2c3d4e5f6a7
Revises: a9ba85ac42fe
Create Date: 2026-12-08 08:00:00.000000
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = 'b2c3d4e5f6a7'
down_revision = 'a9ba85ac42fe'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('relay_configs', sa.Column('provider', sa.String(length=16), nullable=False, server_default='smtp'))


def downgrade() -> None:
    op.drop_column('relay_configs', 'provider')
