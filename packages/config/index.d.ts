export declare const ports: {
  API: number;
  MARKETPLACE_API: number;
  WEB: number;
  MARKETPLACE: number;
  MARKETPLACE_VENDOR: number;
  MOBILE: number;
  MARKETPLACE_MOBILE: number;
  MARKETPLACE_VENDOR_MOBILE: number;
  POSTGRES: number;
  REDIS: number;
  PGBOUNCER: number;
};

export declare const services: {
  api: { origin: string; baseUrl: string };
  marketplaceApi: { origin: string; baseUrl: string };
  web: string;
  marketplace: string;
  marketplaceVendor: string;
  postgres: string;
  redis: string;
};
