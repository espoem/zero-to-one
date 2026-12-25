"""Product pages in Valkey. The shop works without them, only slower."""

from glide import (
    AdvancedGlideClientConfiguration,
    ExpirySet,
    ExpiryType,
    GlideClient,
    GlideClientConfiguration,
    GlideError,
    NodeAddress,
)


class Pages:
    def __init__(self, client: GlideClient, seconds: int) -> None:
        self._client = client
        self._seconds = seconds

    @classmethod
    async def open(cls, port: int, seconds: int) -> Pages:
        configuration = GlideClientConfiguration(
            [NodeAddress("127.0.0.1", port)],
            # The API must start and answer without Valkey, so nothing here waits long.
            lazy_connect=True,
            request_timeout=100,
            advanced_config=AdvancedGlideClientConfiguration(connection_timeout=200),
        )
        return cls(await GlideClient.create(configuration), seconds)

    async def get(self, sku: str) -> bytes | None:
        try:
            return await self._client.get(f"stock:page:{sku}")
        except GlideError as error:
            print(f"no pages: {error}", flush=True)
            return None

    async def keep(self, sku: str, page: str) -> None:
        try:
            expiry = ExpirySet(ExpiryType.SEC, self._seconds)
            await self._client.set(f"stock:page:{sku}", page, expiry=expiry)
        except GlideError:
            pass  # get() has already reported it

    async def forget(self, sku: str) -> None:
        """If this fails, the old page lives until its time is over."""
        try:
            await self._client.delete([f"stock:page:{sku}"])
        except GlideError as error:
            print(f"an old page stays: {error}", flush=True)

    async def close(self) -> None:
        await self._client.close()
