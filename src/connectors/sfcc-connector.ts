import axios, { AxiosInstance } from 'axios';
import { BaseConnector } from './base-connector';
import { ContentResponse, ContentItem } from '../interfaces';

/**
 * Configuration interface for SFCC connector
 */
export interface SFCCConfig {
  clientId: string;
  clientSecret: string;
  organizationId: string;
  shortCode: string;
  siteId?: string;
  apiVersion?: string;
}

/**
 * Salesforce Commerce Cloud Connector
 * Connects to SFCC OCAPI and Data APIs
 */
export class SFCCConnector extends BaseConnector {
  private apiClient: AxiosInstance | null = null;
  private accessToken: string | null = null;
  private tokenExpiry: Date | null = null;
  private sfccConfig!: SFCCConfig;

  constructor() {
    super('sfcc');
  }

  /**
   * Initialize SFCC connector with configuration
   */
  protected async onInitialize(config: Record<string, any>): Promise<void> {
    const processedConfig = this.processConfig();
    
    this.config = {
      clientId: processedConfig.clientId,
      clientSecret: processedConfig.clientSecret,
      organizationId: processedConfig.organizationId,
      shortCode: processedConfig.shortCode,
      siteId: processedConfig.siteId || 'RefArch',
      apiVersion: processedConfig.apiVersion || 'v2'
    };

    // Validate required fields
    if (!this.sfccConfig.clientId || !this.sfccConfig.clientSecret || 
        !this.sfccConfig.organizationId || !this.sfccConfig.shortCode) {
      throw new Error('SFCC connector requires clientId, clientSecret, organizationId, and shortCode');
    }

    // Initialize API client
    this.apiClient = axios.create({
      baseURL: `https://${this.sfccConfig.shortCode}.api.commercecloud.salesforce.com`,
      headers: {
        'Content-Type': 'application/json'
      }
    });

    // Get initial access token
    await this.authenticate();
  }

  /**
   * Authenticate with SFCC using OAuth2 client credentials
   */
  private async authenticate(): Promise<void> {
    try {
      const response = await axios.post(
        `https://account.demandware.com/dw/oauth2/access_token`,
        new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: this.sfccConfig.clientId,
          client_secret: this.sfccConfig.clientSecret
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          }
        }
      );

      this.accessToken = response.data.access_token;
      this.tokenExpiry = new Date(Date.now() + (response.data.expires_in * 1000));

      // Set auth header for API client
      if (this.apiClient) {
        this.apiClient.defaults.headers.common['Authorization'] = `Bearer ${this.accessToken}`;
      }
    } catch (error) {
      throw new Error(`SFCC authentication failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Ensure valid access token, refresh if needed
   */
  private async ensureValidToken(): Promise<void> {
    if (!this.accessToken || !this.tokenExpiry || new Date() >= this.tokenExpiry) {
      await this.authenticate();
    }
  }

  /**
   * Validate connection to SFCC
   */
  async validate(): Promise<boolean> {
    try {
      await this.ensureValidToken();
      
      if (!this.apiClient) {
        return false;
      }

      // Try to fetch site info as a validation check
      const response = await this.apiClient.get(
        `/data/${this.sfccConfig.apiVersion}/organizations/${this.sfccConfig.organizationId}/sites/${this.sfccConfig.siteId}`
      );

      return response.status === 200;
    } catch (error) {
      console.error('SFCC validation failed:', error);
      return false;
    }
  }

  /**
   * Fetch content from SFCC
   */
  async fetch(contentType: string, params?: Record<string, any>): Promise<ContentResponse> {
    await this.ensureValidToken();

    if (!this.apiClient) {
      throw new Error('SFCC connector not initialized');
    }

    const limit = params?.limit || 20;
    const offset = params?.offset || 0;

    try {
      let response;
      let data: any[] = [];
      let total = 0;

      switch (contentType) {
        case 'products':
          response = await this.apiClient.get(
            `/data/${this.sfccConfig.apiVersion}/organizations/${this.sfccConfig.organizationId}/products`,
            {
              params: {
                siteId: this.sfccConfig.siteId,
                limit,
                offset
              }
            }
          );
          data = response.data.data || [];
          total = response.data.total || data.length;
          break;

        case 'categories':
          response = await this.apiClient.get(
            `/data/${this.sfccConfig.apiVersion}/organizations/${this.sfccConfig.organizationId}/categories`,
            {
              params: {
                siteId: this.sfccConfig.siteId,
                limit,
                offset
              }
            }
          );
          data = response.data.data || [];
          total = response.data.total || data.length;
          break;

        case 'orders':
          response = await this.apiClient.get(
            `/data/${this.sfccConfig.apiVersion}/organizations/${this.sfccConfig.organizationId}/orders`,
            {
              params: {
                limit,
                offset
              }
            }
          );
          data = response.data.data || [];
          total = response.data.total || data.length;
          break;

        case 'customers':
          response = await this.apiClient.get(
            `/data/${this.sfccConfig.apiVersion}/organizations/${this.sfccConfig.organizationId}/customers`,
            {
              params: {
                limit,
                offset
              }
            }
          );
          data = response.data.data || [];
          total = response.data.total || data.length;
          break;

        default:
          throw new Error(`Unsupported content type: ${contentType}`);
      }

      // Transform SFCC data to unified content model
      const items: ContentItem[] = data.map((item: any) => ({
        id: item.id || item.productId || item.categoryId || '',
        type: contentType,
        attributes: item,
        metadata: {
          source: 'sfcc',
          locale: params?.locale || 'default'
        }
      }));

      return {
        data: items,
        total,
        limit,
        offset,
        hasMore: offset + data.length < total
      };
    } catch (error) {
      throw new Error(`SFCC fetch failed for ${contentType}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Get supported content types for SFCC
   */
  getSupportedContentTypes(): string[] {
    return ['products', 'categories', 'orders', 'customers', 'inventory', 'promotions'];
  }

  /**
   * Create a product in SFCC
   */
  async create(contentType: string, data: Record<string, any>): Promise<ContentItem> {
    await this.ensureValidToken();

    if (!this.apiClient) {
      throw new Error('SFCC connector not initialized');
    }

    if (contentType !== 'products') {
      throw new Error('Create operation only supported for products');
    }

    try {
      const response = await this.apiClient.post(
        `/data/${this.sfccConfig.apiVersion}/organizations/${this.sfccConfig.organizationId}/products`,
        data,
        {
          params: {
            siteId: this.sfccConfig.siteId
          }
        }
      );

      return {
        id: response.data.id,
        type: contentType,
        attributes: response.data,
        metadata: {
          source: 'sfcc'
        }
      };
    } catch (error) {
      throw new Error(`SFCC create failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Update a product in SFCC
   */
  async update(contentType: string, id: string, data: Record<string, any>): Promise<ContentItem> {
    await this.ensureValidToken();

    if (!this.apiClient) {
      throw new Error('SFCC connector not initialized');
    }

    if (contentType !== 'products') {
      throw new Error('Update operation only supported for products');
    }

    try {
      const response = await this.apiClient.patch(
        `/data/${this.sfccConfig.apiVersion}/organizations/${this.sfccConfig.organizationId}/products/${id}`,
        data,
        {
          params: {
            siteId: this.sfccConfig.siteId
          }
        }
      );

      return {
        id: response.data.id,
        type: contentType,
        attributes: response.data,
        metadata: {
          source: 'sfcc'
        }
      };
    } catch (error) {
      throw new Error(`SFCC update failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Cleanup resources
   */
  protected async onDestroy(): Promise<void> {
    this.accessToken = null;
    this.tokenExpiry = null;
    this.apiClient = null;
  }
}
