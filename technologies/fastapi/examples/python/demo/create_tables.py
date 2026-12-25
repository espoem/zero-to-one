"""Creates the tables. Run it once, before the other programs.

A real project uses Alembic for this (Module 06).
"""

import asyncio

from demo.database import Base, open_engine
from demo.settings import Settings


async def main() -> None:
    async with open_engine(Settings()) as engine, engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)


if __name__ == "__main__":
    asyncio.run(main())
