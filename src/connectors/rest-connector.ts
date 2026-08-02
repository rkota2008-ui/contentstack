import axios, { AxiosInstance } from 'axios';
import { BaseConnector } from './base-connector';
import { ContentResponse, ContentItem } from '../interfaces';

/**
 * Configuration interface for Generic REST connector
 */
export interface RestConfig {
  baseUrl: string;
  auth?: {
    type: 'basic' | 'bearer' | 'api-key' | 'none';
    credentials?: Record<string, any>;
  };
  endpoints?: Record<string, RestEndpointConfig>;
  headers?: Record<string, string>;
}

/**
 * Endpoint configuration
 */
export interface RestEndpointConfig {
  path: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  responseMapping?: Record<string, string>;
  dataPath?: string;
  totalPath?: string;
}

/**
 * Generic REST API Connector
 * Can connect to any RESTful API with configurable mappings
 */
export class RestConnector extends BaseConnector {
  private apiClient: AxiosInstance | null = null;
  private restConfig!: RestConfig;

  constructor(name: string = 'rest') {
    super(name);
  }

  /**
   * Initialize REST connector with configuration
   */
  protected async onInitialize(config: Record<string, any>): Promise<void> {
    const processedConfig = this.processConfig();
    
    this.config = {
      baseUrl: processedConfig.baseUrl,
      auth: processedConfig.auth,
      endpoints: processedConfig.endpoints || {},
      headers: processedConfig.headers || {}
    };

    if (!this.restConfig.baseUrl) {
      throw new Error('REST connector requires baseUrl');
    }

    // Initialize API client
    this.apiClient = axios.create({
      baseURL: this.restConfig.baseUrl,
      headers: {
        'Content-Type': 'application/json',
        ...this.restConfig.headers
      }
    });

    // Configure authentication
    this.configureAuth();
  }

  /**
   * Configure authentication based on config
   */
  private configureAuth(): void {
    if (!this.apiClient || !this.restConfig.auth) {
      return;
    }

    const auth = this.restConfig.auth;

    switch (auth.type) {
      case 'bearer':
        const token = auth.credentials?.token;
        if (token) {
          this.apiClient.defaults.headers.common['Authorization'] = `Bearer ${token}`;
        }
        break;

      case 'basic':
        const username = auth.credentials?.username;
        const password = auth.credentials?.password;
        if (username && password) {
          const encoded = Buffer.from(`${username}:${password}`).toString('base64');
          this.apiClient.defaults.headers.common['Authorization'] = `Basic ${encoded}`;
        }
        break;

      case 'api-key':
        const keyName = auth.credentials?.keyName || 'X-API-Key';
        const keyValue = auth.credentials?.keyValue;
        if (keyValue) {
          this.apiClient.defaults.headers.common[keyName] = keyValue;
        }
        break;

      case 'none':
      default:
        // No authentication needed
        break;
    }
  }

  /**
   * Validate connection to the REST API
   */
  async validate(): Promise<boolean> {
    try {
      if (!this.apiClient) {
        return false;
      }

      // Try a simple GET request to the base URL or health endpoint
      const healthEndpoint = this.restConfig.endpoints?.['health']?.path || '/';
      const response = await this.apiClient.get(healthEndpoint);

      return response.status >= 200 && response.status < 300;
    } catch (error) {
      console.error('REST validation failed:', error);
      return false;
    }
  }

  /**
   * Fetch content from the REST API
   */
  async fetch(contentType: string, params?: Record<string, any>): Promise<ContentResponse> {
    if (!this.apiClient) {
      throw new Error('REST connector not initialized');
    }

    const endpoint = this.restConfig.endpoints?.[contentType];
    
    if (!endpoint) {
      throw new Error(`No endpoint configured for content type: ${contentType}`);
    }

    const method = endpoint.method || 'GET';
    const path = endpoint.path.replace(/{(\w+)}/g, (_, key) => params?.[key] || '');

    try {
      const response = await this.apiClient.request({
        method,
        url: path,
        params: params ? { ...params } : undefined
      });

      // Extract data using configured paths
      const dataPath = endpoint.dataPath || 'data';
      const totalPath = endpoint.totalPath || 'total';

      let data: any[] = [];
      let total = 0;

      // Navigate to data using dot notation path
      if (dataPath) {
        data = this.getPath(response.data, dataPath) || [];
      } else {
        data = Array.isArray(response.data) ? response.data : [];
      }

      // Get total count
      if (totalPath) {
        total = this.getPath(response.data, totalPath) || data.length;
      } else {
        total = response.data.total || data.length;
      }

      // Apply response mapping if configured
      if (endpoint.responseMapping) {
        data = data.map((item: any) => this.applyMapping(item, endpoint.responseMapping!));
      }

      // Transform to unified content model
      const items: ContentItem[] = data.map((item: any) => ({
        id: item.id || item._id || '',
        type: contentType,
        attributes: item,
        metadata: {
          source: this.name
        }
      }));

      const limit = params?.limit || data.length;
      const offset = params?.offset || 0;

      return {
        data: items,
        total,
        limit,
        offset,
        hasMore: offset + data.length < total
      };
    } catch (error) {
      throw new Error(`REST fetch failed for ${contentType}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Create content via REST API
   */
  async create(contentType: string, data: Record<string, any>): Promise<ContentItem> {
    if (!this.apiClient) {
      throw new Error('REST connector not initialized');
    }

    const endpoint = this.restConfig.endpoints?.[contentType];
    
    if (!endpoint) {
      throw new Error(`No endpoint configured for content type: ${contentType}`);
    }

    const method = 'POST';
    const path = endpoint.path;

    try {
      const response = await this.apiClient.request({
        method,
        url: path,
        data
      });

      return {
        id: response.data.id || response.data._id || '',
        type: contentType,
        attributes: response.data,
        metadata: {
          source: this.name
        }
      };
    } catch (error) {
      throw new Error(`REST create failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Update content via REST API
   */
  async update(contentType: string, id: string, data: Record<string, any>): Promise<ContentItem> {
    if (!this.apiClient) {
      throw new Error('REST connector not initialized');
    }

    const endpoint = this.restConfig.endpoints?.[contentType];
    
    if (!endpoint) {
      throw new Error(`No endpoint configured for content type: ${contentType}`);
    }

    const method = endpoint.method === 'GET' ? 'PUT' : (endpoint.method || 'PUT');
    const path = endpoint.path.replace(/{(\w+)}/g, (_, key) => key === 'id' ? id : '');

    try {
      const response = await this.apiClient.request({
        method,
        url: path.includes('{id}') ? path.replace('{id}', id) : `${path}/${id}`,
        data
      });

      return {
        id: response.data.id || response.data._id || id,
        type: contentType,
        attributes: response.data,
        metadata: {
          source: this.name
        }
      };
    } catch (error) {
      throw new Error(`REST update failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Delete content via REST API
   */
  async delete(contentType: string, id: string): Promise<boolean> {
    if (!this.apiClient) {
      throw new Error('REST connector not initialized');
    }

    const endpoint = this.restConfig.endpoints?.[contentType];
    
    if (!endpoint) {
      throw new Error(`No endpoint configured for content type: ${contentType}`);
    }

    const path = endpoint.path.replace(/{(\w+)}/g, (_, key) => key === 'id' ? id : '');

    try {
      await this.apiClient.delete(path.includes('{id}') ? path.replace('{id}', id) : `${path}/${id}`);
      return true;
    } catch (error) {
      throw new Error(`REST delete failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Get supported content types
   */
  getSupportedContentTypes(): string[] {
    return Object.keys(this.restConfig.endpoints || {});
  }

  /**
   * Helper to get nested object property using dot notation
   */
  private getPath(obj: any, path: string): any {
    return path.split('.').reduce((acc, part) => acc?.[part], obj);
  }

  /**
   * Apply field mapping to transform response data
   */
  private applyMapping(item: any, mapping: Record<string, string>): any {
    const result: any = {};
    
    for (const [newKey, oldKey] of Object.entries(mapping)) {
      result[newKey] = this.getPath(item, oldKey);
    }
    
    return result;
  }

  /**
   * Add or update endpoint configuration at runtime
   */
  addEndpoint(contentType: string, config: RestEndpointConfig): void {
    if (!this.restConfig.endpoints) {
      this.restConfig.endpoints = {};
    }
    this.restConfig.endpoints[contentType] = config;
  }
}
