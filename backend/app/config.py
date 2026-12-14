# SPDX-License-Identifier: AGPL-3.0-or-later
"""Application configuration via environment variables."""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    DATABASE_URL: str = "sqlite+aiosqlite:///./herday.db"

    SECRET_KEY: str = "change-me-in-production"
    # Fernet key for the check-in answers; derived from SECRET_KEY when empty.
    WELLBEING_KEY: str = ""
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    JWT_REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USE_TLS: bool = False
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""

    MAGIC_LINK_EXPIRE_MINUTES: int = 15

    # App Store review account: this email signs in with DEMO_CODE, no email sent.
    # Empty DEMO_CODE disables it.
    DEMO_EMAIL: str = "test@demo.fr"
    DEMO_CODE: str = "123456"

    FRONTEND_URL: str = "http://localhost:5173"
    CORS_ORIGINS: list[str] = ["http://localhost:5173"]
    COOKIE_SECURE: bool = False  # Set True in production (HTTPS)

    # Public origin used to build the calendar feed URL (e.g. https://herdays.app).
    # Empty falls back to request.base_url — set this in production if the app
    # runs behind a reverse proxy that doesn't forward the public host.
    PUBLIC_BASE_URL: str = ""

    # Beta (/welcome page): who gets an email on each sign-up (empty = none), the TestFlight
    # public link (empty = testers get invited by email), and the APK served for Android.
    BETA_NOTIFY_EMAIL: str = ""
    TESTFLIGHT_URL: str = ""
    ANDROID_APK_PATH: str = "./data/downloads/HerDays.apk"

    # Apple Universal Links — used to serve apple-app-site-association.
    # Format of APPLE_APP_IDS: ["TEAMID.bundle.id", ...]. Empty disables the endpoint.
    APPLE_APP_IDS: list[str] = []

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


settings = Settings()
