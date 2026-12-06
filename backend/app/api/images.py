from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Request, status
from fastapi.responses import FileResponse

from app.api.auth import current_active_user
from app.models import User
from app.schemas import ImageUploadRead
from app.services.image_service import ImageService, UnsupportedImageError
from app.services.room_service import RoomService

router = APIRouter(tags=["images"])


def get_image_service(request: Request) -> ImageService:
    return request.app.state.images


def get_room_service(request: Request) -> RoomService:
    return request.app.state.rooms


@router.post(
    "/api/rooms/{room_id}/images",
    response_model=ImageUploadRead,
    status_code=status.HTTP_201_CREATED,
)
async def upload_image(
    room_id: Annotated[str, Path(min_length=32, max_length=32)],
    request: Request,
    rooms: Annotated[RoomService, Depends(get_room_service)],
    images: Annotated[ImageService, Depends(get_image_service)],
    user: Annotated[User, Depends(current_active_user)],
) -> ImageUploadRead:
    # Only someone who is in the room right now (joined with its password) may upload.
    if not await rooms.is_user_connected(room_id, str(user.id)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Join the room before uploading images",
        )

    max_bytes = request.app.state.settings.max_image_bytes
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail="Image is too large",
        )
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > max_bytes:
            raise HTTPException(
                status_code=413,
                detail="Image is too large",
            )

    try:
        src = images.store(bytes(data))
    except UnsupportedImageError as error:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only PNG, JPEG, GIF and WebP images are supported",
        ) from error
    return ImageUploadRead(src=src)


@router.get("/api/images/{name}")
async def get_image(
    name: Annotated[str, Path(max_length=64)],
    images: Annotated[ImageService, Depends(get_image_service)],
) -> FileResponse:
    # Served without auth so <img> tags can load it; the random name is the secret.
    image = images.get(name)
    if image is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found")
    return FileResponse(
        image.path,
        media_type=image.media_type,
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
        },
    )
