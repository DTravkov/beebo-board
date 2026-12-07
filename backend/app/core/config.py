import secrets
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_ignore_empty=True,
        extra="ignore",
    )

    frontend_origin: str = "http://localhost:5173"
    app_title: str = "Beebo Board API"
    room_id_length: int = 32
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/beebo_board"
    auth_secret: str = Field(default_factory=lambda: secrets.token_urlsafe(32))
    image_dir: str = "data/images"
    max_image_bytes: int = 10 * 1024 * 1024
    # Seconds between saves of changed board items to the database.
    board_save_interval: float = 1.0

settings = Settings()