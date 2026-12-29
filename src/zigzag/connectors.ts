export type CollectMarketplaceId = 'zigzag' | 'smartstore';

export interface CollectConnector {
  id: CollectMarketplaceId;
}

export const zigzagConnector: CollectConnector = { id: 'zigzag' };

/** 스마트스토어 수집은 확장 자리만 둔다. 이 PR에서 구현하지 않는다. */
export const smartstoreConnector: CollectConnector | null = null;
