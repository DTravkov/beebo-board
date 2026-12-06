import os
import tempfile


os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///:memory:")
os.environ.setdefault("IMAGE_DIR", tempfile.mkdtemp(prefix="beebo-images-"))
