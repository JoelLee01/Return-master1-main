export type MarketplaceId = 'sellmate' | 'smartstore' | 'coupang' | 'zigzag';

export type ReturnMarketplaceId = 'smartstore' | 'coupang' | 'zigzag';

export type ConnectionStatus =
  | 'connected'
  | 'disconnected'
  | 'auth_error'
  | 'permission_denied'
  | 'api_error';

export interface EncryptedPayload {
  v: 1;
  iv: string;
  tag: string;
  ciphertext: string;
}

export interface MarketplaceCredentials {
  // Smartstore (Naver Commerce API)
  clientId?: string;
  clientSecret?: string;
  // Coupang / Zigzag
  accessKey?: string;
  secretKey?: string;
  vendorId?: string;
  // Sellmate
  domain?: string;
  apiKey?: string;
  productListUrl?: string;
}

export interface StoredMarketplaceCredential {
  marketplace: MarketplaceId;
  encrypted: EncryptedPayload;
  masked: Record<string, string>;
  updatedAt: string;
}

export interface ConnectionState {
  marketplace: MarketplaceId;
  status: ConnectionStatus;
  lastTestAt?: string;
  lastSuccessSyncAt?: string;
  lastError?: string;
  authError: boolean;
}

export interface NormalizedReturn {
  marketplace: ReturnMarketplaceId;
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
  claimType?: 'RETURN' | 'EXCHANGE';
}

export interface NormalizedProduct {
  barcode: string;
  productName: string;
  purchaseName: string;
  optionName: string;
  zigzagProductCode: string;
  customProductCode?: string;
}

export interface ConnectorTestResult {
  status: ConnectionStatus;
  message: string;
  permissionOk: boolean;
}

export interface CollectResult {
  items: NormalizedReturn[];
  failedCount: number;
  errors: string[];
}

export interface ProductSyncResult {
  items: NormalizedProduct[];
  failedCount: number;
  errors: string[];
}

export interface MarketplaceConnector {
  id: MarketplaceId;
  testConnection(credentials: MarketplaceCredentials): Promise<ConnectorTestResult>;
  collectReturns?(credentials: MarketplaceCredentials, lookbackDays: number): Promise<CollectResult>;
  syncProducts?(credentials: MarketplaceCredentials): Promise<ProductSyncResult>;
}

export interface SyncMarketplaceResult {
  marketplace: MarketplaceId;
  success: boolean;
  status: 'waiting' | 'running' | 'success' | 'failed';
  newCount: number;
  updatedCount: number;
  duplicateCount: number;
  failedCount: number;
  error?: string;
  startedAt: string;
  finishedAt?: string;
  items?: NormalizedReturn[];
  products?: NormalizedProduct[];
}

export interface SyncRunResult {
  runId: string;
  startedAt: string;
  finishedAt: string;
  elapsedMs: number;
  marketplaces: SyncMarketplaceResult[];
  history?: Array<Record<string, unknown>>;
}
