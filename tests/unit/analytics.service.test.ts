import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/repositories/analytics.repository.js', () => ({
  getUrlAnalytics: vi.fn(),
  getDailyUrlClicks: vi.fn(),
}));

import { getUserUrlAnalytics } from '../../src/services/analytics.service.js';
import {
  getUrlAnalytics,
  getDailyUrlClicks,
} from '../../src/repositories/analytics.repository.js';

describe('analytics service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return null without querying daily clicks when summary is missing', async () => {
    vi.mocked(getUrlAnalytics).mockResolvedValue(null);

    const result = await getUserUrlAnalytics('missing', '1');

    expect(result).toBeNull();
    expect(getDailyUrlClicks).not.toHaveBeenCalled();
  });

  it('should return summary and dailyClicks when URL exists and belongs to user', async () => {
    const summary = {
      shortCode: 'abc',
      totalClicks: '3',
      firstClick: new Date('2026-01-01T00:00:00.000Z'),
      lastClick: new Date('2026-01-02T00:00:00.000Z'),
    };
    const dailyClicks = [
      { date: new Date('2026-01-02'), clicks: '2' },
      { date: new Date('2026-01-01'), clicks: '1' },
    ];

    vi.mocked(getUrlAnalytics).mockResolvedValue(summary);
    vi.mocked(getDailyUrlClicks).mockResolvedValue(dailyClicks);

    const result = await getUserUrlAnalytics('abc', '1');

    expect(result).toEqual({ summary, dailyClicks });
    expect(getUrlAnalytics).toHaveBeenCalledWith('abc', '1');
    expect(getDailyUrlClicks).toHaveBeenCalledWith('abc', '1');
  });
});
