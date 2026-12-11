export class ApiError extends Error {
  constructor(status) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

export function createApiClient({ fetch, baseUrl = '' }) {
  async function request(path, options) {
    const response = await fetch(`${baseUrl}/api/${path}`, { signal: AbortSignal.timeout(8000), ...options });
    if (!response.ok) throw new ApiError(response.status);
    return response;
  }

  return {
    async recordSession(record) {
      await request('sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      });
    },
    async todayStats() {
      const stats = await (await request('stats/today', { cache: 'no-store' })).json();
      if (!stats || !['completedCount', 'focusSeconds'].every(key => Number.isSafeInteger(stats[key]) && stats[key] >= 0)) {
        throw new Error('Invalid daily stats');
      }
      return stats;
    },
    async timerConfig() {
      return (await request('config', { cache: 'no-store' })).json();
    },
  };
}
