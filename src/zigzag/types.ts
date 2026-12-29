export type CollectMarketplaceId = 'zigzag' | 'smartstore';

export interface ZigzagNormalizedReturn {
  marketplace: 'zigzag';
  claimId: string;
  orderNumber: string;
  productOrderNumber: string;
  customerName: string;
  customerPhone?: string;
  productName: string;
  optionName: string;
  quantity: number;
  returnReason: string;
  detailReason?: string;
  pickupTrackingNumber?: string;
  pickupShippingCompany?: string;
  marketplaceStatus?: string;
  collectStatus?: string;
  requestedAt?: string;
  customProductCode?: string;
  claimType: 'RETURN' | 'EXCHANGE';
}

export interface ZigzagCollectResult {
  items: ZigzagNormalizedReturn[];
  failedCount: number;
  errors: string[];
  from: number;
  to: number;
  lookbackDays: number;
}

export interface ZigzagConnectionResult {
  status: 'connected' | 'auth_error' | 'api_error';
  message: string;
}

export class ZigzagApiError extends Error {
  statusCode: number;
  kind: 'auth_error' | 'api_error';

  constructor(message: string, statusCode: number, kind: ZigzagApiError['kind']) {
    super(message);
    this.statusCode = statusCode;
    this.kind = kind;
  }
}
