import { IConnector, ContentResponse, ContentItem, HealthStatus } from '../interfaces';

/**
 * Abstract base class for all connectors
 * Provides common functionality and enforces connector interface
 */
export abstract class BaseConnector implements IConnector {
  public name: string;
  protected config: Record<string, any> = {};
  protected initialized: boolean = false;

  constructor(name: string) {
    this.name = name;
  }

  /**
   * Initialize the connector with configuration
   */
  async initialize(config: Record<string, any>): Promise<void> {
    this.config = config;
    await this.onInitialize(config);
    this.initialized = true;
  }

  /**
   * Hook for connector-specific initialization
   */
  protected abstract onInitialize(config: Record<string, any>): Promise<void>;

  /**
   * Validate connection to the external system
   */
  abstract validate(): Promise<boolean>;

  /**
   * Fetch content from the connected system
   */
  abstract fetch(contentType: string, params?: Record<string, any>): Promise<ContentResponse>;

  /**
   * Create content in the connected system (optional)
   */
  async create?(contentType: string, data: Record<string, any>): Promise<ContentItem> {
    throw new Error('Create operation not supported by this connector');
  }

  /**
   * Update content in the connected system (optional)
   */
  async update?(contentType: string, id: string, data: Record<string, any>): Promise<ContentItem> {
    throw new Error('Update operation not supported by this connector');
  }

  /**
   * Delete content from the connected system (optional)
   */
  async delete?(contentType: string, id: string): Promise<boolean> {
    throw new Error('Delete operation not supported by this connector');
  }

  /**
   * Get supported content types
   */
  abstract getSupportedContentTypes(): string[];

  /**
   * Close connection and cleanup resources
   */
  async destroy?(): Promise<void> {
    this.initialized = false;
    await this.onDestroy?.();
  }

  /**
   * Hook for connector-specific cleanup
   */
  protected async onDestroy?(): Promise<void> {}

  /**
   * Get health status of the connector
   */
  async getHealthStatus(): Promise<HealthStatus> {
    const startTime = Date.now();
    try {
      const isValid = await this.validate();
      const latency = Date.now() - startTime;
      
      if (isValid) {
        return {
          status: 'healthy',
          latency,
          timestamp: new Date()
        };
      } else {
        return {
          status: 'degraded',
          message: 'Connection validation failed',
          latency,
          timestamp: new Date()
        };
      }
    } catch (error) {
      return {
        status: 'unhealthy',
        message: error instanceof Error ? error.message : 'Unknown error',
        latency: Date.now() - startTime,
        timestamp: new Date()
      };
    }
  }

  /**
   * Check if connector is initialized
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Helper method to expand environment variables in config
   */
  protected expandEnvVars(value: string): string {
    if (value.startsWith('env:')) {
      const envVar = value.substring(4);
      const envValue = process.env[envVar];
      if (!envValue) {
        throw new Error(`Environment variable ${envVar} is not set`);
      }
      return envValue;
    }
    return value;
  }

  /**
   * Process config values that might contain environment variable references
   */
  protected processConfig(): Record<string, any> {
    const processed: Record<string, any> = {};
    
    for (const [key, value] of Object.entries(this.config)) {
      if (typeof value === 'string') {
        processed[key] = this.expandEnvVars(value);
      } else {
        processed[key] = value;
      }
    }
    
    return processed;
  }
}
