// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { apiErrorDetail, graceDaysLeft, parseUtc } from './space';

describe('parseUtc', () => {
  it('reads naive backend datetimes as UTC', () => {
    expect(parseUtc('2026-12-14T10:00:00').toISOString()).toBe('2026-12-14T10:00:00.000Z');
  });
  it('keeps explicit zones', () => {
    expect(parseUtc('2026-12-14T10:00:00Z').toISOString()).toBe('2026-12-14T10:00:00.000Z');
    expect(parseUtc('2026-12-14T10:00:00+01:00').toISOString()).toBe('2026-12-14T09:00:00.000Z');
  });
});

describe('graceDaysLeft', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T12:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('is null without a grace period', () => {
    expect(graceDaysLeft(null)).toBeNull();
  });
  it('rounds up, so a fresh 7-day grace shows 7 (not 6)', () => {
    expect(graceDaysLeft('2026-12-21T11:59:00')).toBe(7);
    expect(graceDaysLeft('2026-12-14T13:00:00')).toBe(1);
  });
  it('is 0 once over, never negative', () => {
    expect(graceDaysLeft('2026-12-10T00:00:00')).toBe(0);
  });
  it('is null on garbage', () => {
    expect(graceDaysLeft('pas une date')).toBeNull();
  });
});

describe('apiErrorDetail', () => {
  it('extracts the backend detail code', () => {
    expect(apiErrorDetail(new ApiError(409, '{"detail":"error.history_choice_required"}'))).toBe(
      'error.history_choice_required',
    );
  });
  it('ignores validation lists, non-JSON bodies and foreign errors', () => {
    expect(apiErrorDetail(new ApiError(422, '{"detail":[{"msg":"x"}]}'))).toBeNull();
    expect(apiErrorDetail(new ApiError(500, 'Internal Server Error'))).toBeNull();
    expect(apiErrorDetail(new Error('{"detail":"x"}'))).toBeNull();
  });
});
