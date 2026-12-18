# SPDX-License-Identifier: AGPL-3.0-or-later
"""Authentication request/response schemas."""

from pydantic import BaseModel, EmailStr, field_validator

from app.services.email import EMAIL_LOCALES


class MagicLinkRequest(BaseModel):
    """Request to send a magic link email."""

    email: EmailStr
    # App language, so the code e-mail matches it (« de-DE » → de; unknown → fr).
    locale: str = "fr"

    @field_validator("locale", mode="before")
    @classmethod
    def _email_locale(cls, value: object) -> str:
        lang = str(value or "fr")[:2].lower()
        return lang if lang in EMAIL_LOCALES else "fr"


class VerifyRequest(BaseModel):
    """Request to verify a magic link token."""

    token: str
    email: str


class TokenResponse(BaseModel):
    """JWT token response."""

    access_token: str
    refresh_token: str | None = None
    token_type: str = "bearer"


class RefreshRequest(BaseModel):
    """Optional body for refresh — used by native clients without cookies."""

    refresh_token: str | None = None
