from __future__ import annotations

from typing import Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    start: int = 0
    limit: int = 50
    count: int = 0

    @classmethod
    def build(cls, items: list[T], total: int, start: int, limit: int) -> "Page[T]":
        return cls(items=items, total=total, start=start, limit=limit, count=len(items))


class MessageResponse(BaseModel):
    detail: str
    ok: bool = True


class ErrorResponse(BaseModel):
    detail: str
    code: str | None = None


class OkResponse(BaseModel):
    ok: bool = True
    detail: str = Field(default="ok")
