"""All settings in one place. They are read and checked once, at the start."""

from typing import Annotated

from fastapi import Depends
from pydantic import BaseModel, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Limits(BaseModel, extra="forbid"):  # otherwise a misspelled name would be ignored
    documents: int = Field(default=1000, ge=1)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="SHELF_",
        env_nested_delimiter="__",  # SHELF_LIMITS__DOCUMENTS=50
        env_file=".env",
        hide_input_in_errors=True,  # otherwise a wrong secret would appear in the log
    )

    admin_token: SecretStr = Field(min_length=16)
    limits: Limits = Limits()


def load_settings() -> Settings:
    return Settings()


type SettingsDep = Annotated[Settings, Depends(load_settings, scope="lifespan")]
