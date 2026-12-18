# SPDX-License-Identifier: AGPL-3.0-or-later
"""Email service for sending magic link authentication emails."""

import logging
from email.message import EmailMessage
from typing import TYPE_CHECKING

import aiosmtplib

from app.config import settings

if TYPE_CHECKING:
    from app.models.beta_signup import BetaSignup

logger = logging.getLogger(__name__)

# Languages the e-mails are written in; anything else gets French.
EMAIL_LOCALES = ("fr", "en", "de")


async def send_magic_link_email(
    email: str,
    token: str,
    locale: str = "fr",
) -> None:
    """Send a login email with a 6-digit code and a clickable verify link.

    If SMTP is not configured, logs the code/link instead of sending.
    """
    link = (
        f"{settings.FRONTEND_URL}/verify"
        f"?token={token}&email={email}"
    )

    subjects = {
        "fr": f"Code HerDays : {token}",
        "en": f"HerDays code: {token}",
        "de": f"HerDays-Code: {token}",
    }
    bodies = {
        "fr": (
            f"Bonjour,\n\n"
            f"Ton code de connexion HerDays :\n\n"
            f"    {token}\n\n"
            f"Saisis-le dans l'application pour te connecter.\n\n"
            f"Ou clique sur ce lien si tu es sur navigateur :\n"
            f"{link}\n\n"
            f"Ce code expire dans {settings.MAGIC_LINK_EXPIRE_MINUTES} minutes.\n\n"
            f"Si tu n'as pas demandé ce code, ignore cet e-mail."
        ),
        "en": (
            f"Hello,\n\n"
            f"Your HerDays login code:\n\n"
            f"    {token}\n\n"
            f"Enter it in the app to sign in.\n\n"
            f"Or click this link if you're on a browser:\n"
            f"{link}\n\n"
            f"This code expires in {settings.MAGIC_LINK_EXPIRE_MINUTES} minutes.\n\n"
            f"If you did not request this code, please ignore this email."
        ),
        "de": (
            f"Hallo,\n\n"
            f"dein HerDays-Anmeldecode:\n\n"
            f"    {token}\n\n"
            f"Gib ihn in der App ein, um dich anzumelden.\n\n"
            f"Oder klick auf diesen Link, wenn du im Browser bist:\n"
            f"{link}\n\n"
            f"Dieser Code läuft in {settings.MAGIC_LINK_EXPIRE_MINUTES} Minuten ab.\n\n"
            f"Wenn du diesen Code nicht angefordert hast, ignoriere diese E-Mail."
        ),
    }

    subject = subjects.get(locale, subjects["fr"])
    body = bodies.get(locale, bodies["fr"])

    if not settings.SMTP_HOST:
        logger.warning("SMTP not configured — code printed to console")
        print("\n" + "=" * 60)
        print(f"  LOGIN CODE for {email}: {token}")
        print(f"  Link: {link}")
        print("=" * 60 + "\n")
        return

    await _send(email, subject, body)


async def send_space_invite_email(
    to: str,
    inviter_email: str,
    token: str,
    invitee_role: str,
    locale: str = "fr",
) -> None:
    """Invite someone into a couple space.

    ``invitee_role == "menstruating"``: the partner asks for her consent to
    follow her cycle. The wording is plain and neutral: she can accept,
    decline, or simply ignore it — declining is never shown to him as such.
    """
    link = f"{settings.FRONTEND_URL}/invite/{token}"
    if invitee_role == "menstruating":
        subjects = {
            "fr": "HerDays : ton accord est demandé",
            "en": "HerDays: your consent is requested",
            "de": "HerDays: Deine Zustimmung wird erbeten",
        }
        bodies = {
            "fr": (
                f"Bonjour,\n\n"
                f"{inviter_email} utilise HerDays, une application qui aide un partenaire "
                f"à comprendre le cycle menstruel de sa compagne, et voudrait suivre le tien "
                f"avec ton accord.\n\n"
                f"Si tu acceptes, tu obtiens ton propre accès au même espace : tu vois tout ce "
                f"qu'il voit, tu peux corriger les dates, et tu peux lui retirer l'accès à tout "
                f"moment.\n\n"
                f"Pour voir ce que cela implique, accepter ou refuser :\n{link}\n\n"
                f"Tu peux aussi simplement ignorer ce message. Sans ton accord, son accès "
                f"s'arrête au bout de quelques jours.\n"
            ),
            "en": (
                f"Hello,\n\n"
                f"{inviter_email} uses HerDays, an app that helps a partner understand "
                f"their companion's menstrual cycle, and would like to follow yours with your "
                f"consent.\n\n"
                f"If you accept, you get your own access to the same space: you see everything "
                f"they see, you can correct the dates, and you can revoke their access at any "
                f"time.\n\n"
                f"To see what this means, accept or decline:\n{link}\n\n"
                f"You can also simply ignore this message. Without your consent, their access "
                f"stops after a few days.\n"
            ),
            "de": (
                f"Hallo,\n\n"
                f"{inviter_email} nutzt HerDays, eine App, die Partnern hilft, den "
                f"Menstruationszyklus ihrer Partnerin zu verstehen, und möchte deinen Zyklus "
                f"mit deiner Zustimmung verfolgen.\n\n"
                f"Wenn du zustimmst, erhältst du deinen eigenen Zugang zum selben Bereich: Du "
                f"siehst alles, was er sieht, kannst die Daten korrigieren und ihm den Zugang "
                f"jederzeit entziehen.\n\n"
                f"Details ansehen, zustimmen oder ablehnen:\n{link}\n\n"
                f"Du kannst diese Nachricht auch einfach ignorieren. Ohne deine Zustimmung "
                f"endet sein Zugang nach wenigen Tagen.\n"
            ),
        }
    else:
        subjects = {
            "fr": "HerDays : une invitation à partager son cycle",
            "en": "HerDays: an invitation to share a cycle",
            "de": "HerDays: Einladung, einen Zyklus zu teilen",
        }
        bodies = {
            "fr": (
                f"Bonjour,\n\n"
                f"{inviter_email} t'invite à suivre son cycle menstruel sur HerDays, pour mieux "
                f"comprendre ce qu'elle traverse au fil du mois.\n\n"
                f"Pour rejoindre son espace :\n{link}\n"
            ),
            "en": (
                f"Hello,\n\n"
                f"{inviter_email} invites you to follow their menstrual cycle on HerDays, to "
                f"better understand what they go through each month.\n\n"
                f"To join their space:\n{link}\n"
            ),
            "de": (
                f"Hallo,\n\n"
                f"{inviter_email} lädt dich ein, ihren Menstruationszyklus auf HerDays zu "
                f"verfolgen, um besser zu verstehen, was sie im Laufe des Monats erlebt.\n\n"
                f"Ihrem Bereich beitreten:\n{link}\n"
            ),
        }
    subject = subjects.get(locale, subjects["fr"])
    body = bodies.get(locale, bodies["fr"])
    if not settings.SMTP_HOST:
        logger.warning("SMTP not configured — invitation printed to console")
        print("\n" + "=" * 60)
        print(f"  INVITE for {to} ({invitee_role}): {link}")
        print("=" * 60 + "\n")
        return
    await _send(to, subject, body)


async def send_beta_signup_notification(signup: "BetaSignup") -> None:
    """Tell the maintainer (BETA_NOTIFY_EMAIL) that someone signed up on /welcome."""
    if not settings.BETA_NOTIFY_EMAIL:
        return
    platform = {"ios": "iPhone", "android": "Android"}.get(signup.platform, signup.platform)
    body = (
        f"Nouvelle inscription à la bêta HerDays :\n\n"
        f"Prénom : {signup.first_name}\n"
        f"E-mail : {signup.email}\n"
        f"Téléphone : {platform}\n"
        f"Connu par : {signup.source or '—'}\n\n"
        f"Message :\n{signup.message or '—'}\n"
    )
    if not settings.SMTP_HOST:
        logger.warning("SMTP not configured — beta sign-up notification printed to console")
        print(body)
        return
    await _send(settings.BETA_NOTIFY_EMAIL, f"HerDays bêta : {signup.first_name} ({platform})", body)


async def _send(to: str, subject: str, body: str) -> None:
    message = EmailMessage()
    message["From"] = settings.SMTP_FROM
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)

    await aiosmtplib.send(
        message,
        hostname=settings.SMTP_HOST,
        port=settings.SMTP_PORT,
        username=settings.SMTP_USER,
        password=settings.SMTP_PASSWORD,
        use_tls=settings.SMTP_USE_TLS,
        start_tls=not settings.SMTP_USE_TLS,
    )
