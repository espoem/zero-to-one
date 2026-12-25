"""The only place that reads the environment. A wrong value stops the start."""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    mongodb_url: str = "mongodb://127.0.0.1:27470/?replicaSet=stock"
    # For one operation, or for a whole transaction with all its attempts. Without a limit of ours,
    # PyMongo repeats a transaction for two minutes.
    mongodb_seconds: int = 5
    kafka: str = "127.0.0.1:9470"
    valkey_port: int = 6470
    # How old a product page may be if somebody changes the pieces without the API.
    page_seconds: int = 5


settings = Settings()
