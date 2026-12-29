import { MarketplaceConnector } from '../types';
import { collectZigzagReturns, testZigzagConnection } from '../zigzag/collect';
import { zigzagEnvConfigured } from '../zigzag/env';

export const ZigzagConnector: MarketplaceConnector = {
  id: 'zigzag',

  async testConnection(_credentials) {
    if (!zigzagEnvConfigured()) {
      return {
        status: 'auth_error',
        message: '지그재그 키는 .env.local의 ZIGZAG_ACCESS_KEY / ZIGZAG_SECRET_KEY만 사용합니다.',
        permissionOk: false,
      };
    }
    return testZigzagConnection();
  },

  async collectReturns(_credentials, lookbackDays) {
    const lastSuccessSyncAt = lookbackDays > 7
      ? new Date(Date.now() - (lookbackDays - 3) * 24 * 60 * 60 * 1000).toISOString()
      : null;
    const collected = await collectZigzagReturns({ lastSuccessSyncAt });
    return {
      items: collected.items,
      failedCount: collected.failedCount,
      errors: collected.errors,
    };
  },
};
