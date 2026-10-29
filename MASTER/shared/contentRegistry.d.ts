export type MasterSiteKey = 'passenger' | 'driver' | 'admin';
export declare const SITE_CONTENT_LOCALES: readonly string[];
export declare const PUBLIC_CONTENT_KEYS: Readonly<Record<MasterSiteKey, readonly string[]>>;
export declare function isPublicContentKey(site: MasterSiteKey, key: string): boolean;
