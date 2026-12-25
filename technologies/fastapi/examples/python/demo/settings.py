"""The settings of all programs of the demo."""

from datetime import timedelta

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="DEMO_", hide_input_in_errors=True)

    # For psycopg and SQLAlchemy: postgresql+psycopg://user:password@host:port/name
    database_url: SecretStr
    pool_size: int = Field(default=5, ge=1)
    lease: timedelta = timedelta(seconds=30)
    attempts: int = Field(default=3, ge=1)
    retry_pause: timedelta = timedelta(seconds=5)
    lame_duck: int = Field(default=3, ge=0)
    # A pause after each page. It makes small examples slow enough to watch them.
    page_pause: timedelta = timedelta(0)
