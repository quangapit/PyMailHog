from __future__ import annotations

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.relay import RelayConfig


class RelayRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list(self) -> list[RelayConfig]:
        return list((await self.session.scalars(select(RelayConfig).order_by(RelayConfig.id))).all())

    async def get(self, relay_id: int) -> RelayConfig | None:
        return await self.session.get(RelayConfig, relay_id)

    async def by_name(self, name: str) -> RelayConfig | None:
        return await self.session.scalar(select(RelayConfig).where(RelayConfig.name == name))

    async def get_default(self) -> RelayConfig | None:
        return await self.session.scalar(
            select(RelayConfig).where(RelayConfig.is_default.is_(True)).order_by(RelayConfig.id)
        )

    async def create(self, **fields: object) -> RelayConfig:
        relay = RelayConfig(**fields)
        self.session.add(relay)
        await self.session.commit()
        await self.session.refresh(relay)
        return relay

    async def update(self, relay: RelayConfig, **fields: object) -> RelayConfig:
        for key, value in fields.items():
            if value is not None:
                setattr(relay, key, value)
        await self.session.commit()
        await self.session.refresh(relay)
        return relay

    async def clear_default(self, except_id: int | None = None) -> None:
        stmt = update(RelayConfig).values(is_default=False)
        if except_id is not None:
            stmt = stmt.where(RelayConfig.id != except_id)
        await self.session.execute(stmt)
        await self.session.commit()

    async def delete(self, relay: RelayConfig) -> None:
        await self.session.delete(relay)
        await self.session.commit()
