/**
 * Base content item interface
 */
export interface ContentItem {
  id: string;
  type: string;
  attributes: Record<string, any>;
  metadata?: ContentMetadata;
}

/**
 * Metadata for content items
 */
export interface ContentMetadata {
  source: string;
  createdAt?: Date;
  updatedAt?: Date;
  version?: string;
  locale?: string;
}

/**
 * Connector configuration
 */
export interface ConnectorConfig {
  name: string;
  type: string;
  enabled: boolean;
  config: Record<string, any>;
}

/**
 * Query parameters for content fetching
 */
export interface ContentQuery {
  contentType: string;
  source?: string;
  params?: Record<string, any>;
  filters?: ContentFilter[];
  limit?: number;
  offset?: number;
  sort?: SortOption[];
}

/**
 * Filter options
 */
export interface ContentFilter {
  field: string;
  operator: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'contains';
  value: any;
}

/**
 * Sort options
 */
export interface SortOption {
  field: string;
  direction: 'asc' | 'desc';
}

/**
 * Response wrapper
 */
export interface ContentResponse<T = any> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

/**
 * Base connector interface that all connectors must implement
 */
export interface IConnector {
  /**
   * Connector name/identifier
   */
  name: string;

  /**
   * Initialize the connector with configuration
   */
  initialize(config: Record<string, any>): Promise<void>;

  /**
   * Validate connection to the external system
   */
  validate(): Promise<boolean>;

  /**
   * Fetch content from the connected system
   */
  fetch(contentType: string, params?: Record<string, any>): Promise<ContentResponse>;

  /**
   * Create content in the connected system
   */
  create?(contentType: string, data: Record<string, any>): Promise<ContentItem>;

  /**
   * Update content in the connected system
   */
  update?(contentType: string, id: string, data: Record<string, any>): Promise<ContentItem>;

  /**
   * Delete content from the connected system
   */
  delete?(contentType: string, id: string): Promise<boolean>;

  /**
   * Get supported content types
   */
  getSupportedContentTypes(): string[];

  /**
   * Close connection and cleanup resources
   */
  destroy?(): Promise<void>;
}

/**
 * Authentication configuration
 */
export interface AuthConfig {
  type: 'basic' | 'bearer' | 'oauth2' | 'api-key' | 'custom';
  credentials?: Record<string, any>;
}

/**
 * Health check result
 */
export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  message?: string;
  latency?: number;
  timestamp: Date;
}
