import { MarketplaceConnector, MarketplaceId } from '../types';
import { CoupangConnector } from './CoupangConnector';
import { SellmateConnector } from './SellmateConnector';
import { SmartstoreConnector } from './SmartstoreConnector';
import { ZigzagConnector } from './ZigzagConnector';

const CONNECTORS: Record<MarketplaceId, MarketplaceConnector> = {
  sellmate: SellmateConnector,
  smartstore: SmartstoreConnector,
  coupang: CoupangConnector,
  zigzag: ZigzagConnector,
};

export function getConnector(id: MarketplaceId): MarketplaceConnector {
  return CONNECTORS[id];
}

export const RETURN_MARKETPLACES: MarketplaceId[] = ['smartstore', 'coupang', 'zigzag'];
