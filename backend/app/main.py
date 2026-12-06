import asyncio
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from pathlib import Path

from app.api import auth as auth_api
from app.api import images as images_api
from app.api import rooms as rooms_api
from app.api import websocket as websocket_api
from app.core.config import Settings
from app.core.database import create_db_and_tables, engine, session_factory
from app.repositories.image_repository import FileImageRepository
from app.repositories.room_repository import InMemoryRoomRepository
from app.repositories.sql_board_repository import SqlBoardRepository
from app.services.image_service import ImageService
from app.services.room_service import RoomService

settings = Settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    await create_db_and_tables()
    app.state.boards = SqlBoardRepository(session_factory)
    rooms = RoomService(InMemoryRoomRepository(), app.state.boards)
    app.state.rooms = rooms
    app.state.images = ImageService(FileImageRepository(Path(settings.image_dir)))
    saver = asyncio.create_task(rooms.save_periodically(settings.board_save_interval))
    try:
        yield
    finally:
        saver.cancel()
        with suppress(asyncio.CancelledError):
            await saver
        await rooms.save_changes()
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
    application.include_router(images_api.router)
    application.include_router(websocket_api.router)
    application.include_router(auth_api.router)

    @application.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return application


app = create_app()
