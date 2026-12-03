from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import auth as auth_api
from app.api import rooms as rooms_api
from app.api import websocket as websocket_api
from app.core.config import Settings
from app.core.database import create_db_and_tables, engine
from app.repositories.room_repository import InMemoryRoomRepository
from app.services.room_service import RoomService

settings = Settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    await create_db_and_tables()
    app.state.rooms = RoomService(InMemoryRoomRepository())
    try:
        yield
    finally:
        app.state.rooms = None
        await engine.dispose()


def create_app() -> FastAPI:
    application = FastAPI(
        title=settings.app_title,
        lifespan=lifespan,
    )
    application.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin],
        allow_methods=["*"],
        allow_headers=["*"],
    )
    application.state.settings = settings

    application.include_router(rooms_api.router)
    application.include_router(websocket_api.router)
    application.include_router(auth_api.router)

    @application.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return application


app = create_app()
