// SPDX-License-Identifier: AGPL-3.0-or-later
// Constants and types shared with backend/app/services/cycle_engine.py, which
// does all the computing. See docs/CYCLE_ENGINE.md.

export const DEFAULT_PERIOD_DURATION = 5;
export const MIN_CYCLE_LENGTH = 18;
export const MAX_CYCLE_LENGTH = 45; // above this, a "cycle" is almost certainly a missed log

export type Phase =
  | 'menstruation'
  | 'post_menstrual'
  | 'pre_ovulatory'
  | 'ovulation'
  | 'post_ovulatory'
  | 'pre_menstrual';
