# SPDX-License-Identifier: AGPL-3.0-or-later
"""Journal domain constants and the « what may the partner see » rule.

The pastille catalogue is the fixed set of quick-tap "moments" a user can
attach to a daily entry. Labels live in the frontend i18n (journal.pastilles.*);
the backend only validates ids and counts frequencies.
Keep in sync with frontend/src/constants/phase-meta.ts (PASTILLE_IDS).
"""

import uuid

from sqlalchemy import func, or_

from app.models.journal import JournalEntry

PASTILLE_IDS: tuple[str, ...] = (
    "dispute",
    "fatigue",
    "repli",
    "coquin",
    "tendresse",
    "rires",
    "douleur",
    "ventre",
    "larmes",
    "bon-moment",
    "energie",
    "pulsion",
    "conversation",
)


def shared_by_partner(space_id: uuid.UUID, user_id: uuid.UUID) -> tuple:
    """Filters: entries of the OTHER members of the space that ``user_id`` may see.

    An entry holding only a personal note is left out altogether: even its
    existence stays private.
    """
    return (
        JournalEntry.space_id == space_id,
        JournalEntry.user_id != user_id,
        or_(
            JournalEntry.pastilles_json.notin_(["", "[]"]),  # type: ignore[attr-defined]
            *(
                func.trim(func.coalesce(column, "")) != ""
                for column in (JournalEntry.free_text, JournalEntry.helpful, JournalEntry.not_helpful)
            ),
        ),
    )
