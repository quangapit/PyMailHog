from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User


class UserRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, user_id: int) -> User | None:
        return await self.session.get(User, user_id)

    async def by_email(self, email: str) -> User | None:
        return await self.session.scalar(select(User).where(User.email == email.lower()))

    async def list(self, offset: int = 0, limit: int = 50) -> tuple[list[User], int]:
        total = int(await self.session.scalar(select(func.count()).select_from(User)) or 0)
        rows = (
            await self.session.scalars(
                select(User).order_by(User.id).offset(max(offset, 0)).limit(min(limit, 200))
            )
        ).all()
        return list(rows), total

    async def count(self) -> int:
        return int(await self.session.scalar(select(func.count()).select_from(User)) or 0)

    async def create(
        self,
        *,
        email: str,
        hashed_password: str,
        role: str,
        full_name: str = "",
    ) -> User:
        user = User(
            email=email.lower(),
            hashed_password=hashed_password,
            role=role,
            full_name=full_name,
        )
        self.session.add(user)
        await self.session.commit()
        await self.session.refresh(user)
        return user

    async def delete(self, user: User) -> None:
        await self.session.delete(user)
        await self.session.commit()
