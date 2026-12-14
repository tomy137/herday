# SPDX-License-Identifier: AGPL-3.0-or-later
"""
HerDay Backend - FastAPI application.

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published
by the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.
"""

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.config import settings
from app.database import create_db_and_tables
from app.routers import (
    auth,
    beta,
    calendar,
    cycles,
    echoes,
    events,
    journal,
    phases,
    space,
    users,
    wellbeing,
)

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Create DB tables on startup."""
    await create_db_and_tables()
    yield


def create_app() -> FastAPI:
    """FastAPI application factory."""
    app = FastAPI(
        title="HerDays API",
        version="0.2.0-beta",
        lifespan=lifespan,
    )

    # Capacitor webviews use these origins: capacitor:// on iOS, https://localhost on Android.
    capacitor_origins = ["capacitor://localhost", "https://localhost", "ionic://localhost"]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.CORS_ORIGINS) + capacitor_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth.router)
    app.include_router(events.router)
    app.include_router(cycles.router)
    app.include_router(phases.router)
    app.include_router(journal.router)
    app.include_router(echoes.router)
    app.include_router(users.router)
    app.include_router(calendar.router)
    app.include_router(beta.router)
    app.include_router(space.router)
    app.include_router(wellbeing.router)

    @app.get("/api/health")
    async def health():
        return {"status": "ok"}

    if settings.APPLE_APP_IDS:
        @app.get("/.well-known/apple-app-site-association")
        async def apple_app_site_association():
            return {
                "applinks": {
                    "details": [
                        {
                            "appIDs": settings.APPLE_APP_IDS,
                            "components": [
                                {
                                    "/": "/verify",
                                    "?": {"token": "?*"},
                                    "comment": "Magic link verify",
                                }
                            ],
                        }
                    ]
                }
            }

    # Serve frontend static files (Docker build copies them to /app/static)
    if STATIC_DIR.is_dir():
        @app.get("/{full_path:path}")
        async def serve_spa(full_path: str):
            file = STATIC_DIR / full_path
            if file.is_file():
                return FileResponse(file)
            return FileResponse(STATIC_DIR / "index.html")

    return app


app = create_app()
