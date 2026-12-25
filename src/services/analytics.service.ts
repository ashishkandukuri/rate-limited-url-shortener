import {
  getUrlAnalytics,
  getDailyUrlClicks,
} from '../repositories/analytics.repository.js';

export async function getUserUrlAnalytics(shortCode: string, userId: string) {
  const summary = await getUrlAnalytics(shortCode, userId);

  if (!summary) {
    return null;
  }

  const dailyClicks = await getDailyUrlClicks(shortCode, userId);

  return {
    summary,
    dailyClicks,
  };
}
