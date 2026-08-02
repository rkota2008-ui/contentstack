import { IConnector, ContentResponse, ContentQuery, ContentItem, ConnectorConfig, HealthStatus } from '../interfaces';

/**
 * Main Content Stack class that orchestrates multiple connectors
 */
export class ContentStack {
  private connectors: Map<string, IConnector> = new Map();
  private defaultSource: string | null = null;

  /**
   * Register a connector with the content stack
   */
  registerConnector(name: string, connector: IConnector): void {
    if (this.connectors.has(name)) {
      console.warn(`Connector '${name}' already exists. Overwriting.`);
    }
    this.connectors.set(name, connector);
    
    // Set as default if it's the first connector
    if (!this.defaultSource) {
      this.defaultSource = name;
    }
  }

  /**
   * Unregister a connector
   */
  unregisterConnector(name: string): boolean {
    const existed = this.connectors.has(name);
    this.connectors.delete(name);
    
    // Reset default if needed
    if (this.defaultSource === name) {
      this.defaultSource = this.connectors.size > 0 
        ? Array.from(this.connectors.keys())[0] 
        : null;
    }
    
    return existed;
  }

  /**
   * Get a connector by name
   */
  getConnector(name: string): IConnector | undefined {
    return this.connectors.get(name);
  }

  /**
   * List all registered connectors
   */
  listConnectors(): string[] {
    return Array.from(this.connectors.keys());
  }

  /**
   * Initialize a connector with configuration
   */
  async initializeConnector(name: string, config: Record<string, any>): Promise<void> {
    const connector = this.connectors.get(name);
    
    if (!connector) {
      throw new Error(`Connector '${name}' not found`);
    }

    await connector.initialize(config);
  }

  /**
   * Fetch content from one or more sources
   */
  async getContent(query: ContentQuery): Promise<ContentResponse> {
    const { contentType, source, params = {}, limit = 20, offset = 0 } = query;
    
    // Determine which connector(s) to use
    let connectorsToQuery: IConnector[] = [];
    
    if (source) {
      const connector = this.connectors.get(source);
      if (!connector) {
        throw new Error(`Connector '${source}' not found`);
      }
      connectorsToQuery = [connector];
    } else if (this.defaultSource) {
      const connector = this.connectors.get(this.defaultSource);
      if (connector) {
        connectorsToQuery = [connector];
      }
    } else {
      // Query all connectors that support this content type
      for (const connector of this.connectors.values()) {
        const supportedTypes = connector.getSupportedContentTypes?.() || [];
        if (supportedTypes.includes(contentType)) {
          connectorsToQuery.push(connector);
        }
      }
    }

    if (connectorsToQuery.length === 0) {
      throw new Error(`No connectors available for content type '${contentType}'`);
    }

    // If multiple connectors, aggregate results
    if (connectorsToQuery.length === 1) {
      return connectorsToQuery[0].fetch(contentType, { ...params, limit, offset });
    } else {
      return this.aggregateFromMultipleSources(connectorsToQuery, contentType, params, limit, offset);
    }
  }

  /**
   * Aggregate content from multiple connectors
   */
  private async aggregateFromMultipleSources(
    connectors: IConnector[],
    contentType: string,
    params: Record<string, any>,
    limit: number,
    offset: number
  ): Promise<ContentResponse> {
    const allResults = await Promise.all(
      connectors.map(connector => 
        connector.fetch(contentType, { ...params, limit, offset })
          .catch(error => {
            console.error(`Failed to fetch from ${connector.name}:`, error);
            return { data: [], total: 0, limit: 0, offset: 0, hasMore: false };
          })
      )
    );

    // Combine results
    const allData = allResults.flatMap(result => result.data);
    const total = allResults.reduce((sum, result) => sum + result.total, 0);
    
    // Apply pagination after aggregation
    const paginatedData = allData.slice(offset, offset + limit);

    return {
      data: paginatedData,
      total,
      limit,
      offset,
      hasMore: offset + paginatedData.length < total
    };
  }

  /**
   * Create content in a specific source
   */
  async createContent(
    contentType: string,
    data: Record<string, any>,
    source?: string
  ): Promise<ContentItem> {
    const connectorName = source || this.defaultSource;
    
    if (!connectorName) {
      throw new Error('No connector specified and no default source set');
    }

    const connector = this.connectors.get(connectorName);
    
    if (!connector) {
      throw new Error(`Connector '${connectorName}' not found`);
    }

    if (!connector.create) {
      throw new Error(`Connector '${connectorName}' does not support create operations`);
    }

    return connector.create(contentType, data);
  }

  /**
   * Update content in a specific source
   */
  async updateContent(
    contentType: string,
    id: string,
    data: Record<string, any>,
    source?: string
  ): Promise<ContentItem> {
    const connectorName = source || this.defaultSource;
    
    if (!connectorName) {
      throw new Error('No connector specified and no default source set');
    }

    const connector = this.connectors.get(connectorName);
    
    if (!connector) {
      throw new Error(`Connector '${connectorName}' not found`);
    }

    if (!connector.update) {
      throw new Error(`Connector '${connectorName}' does not support update operations`);
    }

    return connector.update(contentType, id, data);
  }

  /**
   * Delete content from a specific source
   */
  async deleteContent(
    contentType: string,
    id: string,
    source?: string
  ): Promise<boolean> {
    const connectorName = source || this.defaultSource;
    
    if (!connectorName) {
      throw new Error('No connector specified and no default source set');
    }

    const connector = this.connectors.get(connectorName);
    
    if (!connector) {
      throw new Error(`Connector '${connectorName}' not found`);
    }

    if (!connector.delete) {
      throw new Error(`Connector '${connectorName}' does not support delete operations`);
    }

    return connector.delete(contentType, id);
  }

  /**
   * Get health status of all connectors
   */
  async getHealthStatus(): Promise<Map<string, HealthStatus>> {
    const statusMap = new Map<string, HealthStatus>();

    for (const [name, connector] of this.connectors.entries()) {
      try {
        if ((connector as any).getHealthStatus) {
          const status = await (connector as any).getHealthStatus();
          statusMap.set(name, status);
        } else {
          // Fallback health check
          const isValid = await connector.validate();
          statusMap.set(name, {
            status: isValid ? 'healthy' : 'unhealthy',
            timestamp: new Date()
          });
        }
      } catch (error) {
        statusMap.set(name, {
          status: 'unhealthy',
          message: error instanceof Error ? error.message : 'Unknown error',
          timestamp: new Date()
        });
      }
    }

    return statusMap;
  }

  /**
   * Get supported content types across all connectors
   */
  getSupportedContentTypes(): string[] {
    const allTypes = new Set<string>();
    
    for (const connector of this.connectors.values()) {
      const types = connector.getSupportedContentTypes?.() || [];
      types.forEach(type => allTypes.add(type));
    }
    
    return Array.from(allTypes);
  }

  /**
   * Set the default connector source
   */
  setDefaultSource(name: string): void {
    if (!this.connectors.has(name)) {
      throw new Error(`Connector '${name}' not found`);
    }
    this.defaultSource = name;
  }

  /**
   * Get the current default source
   */
  getDefaultSource(): string | null {
    return this.defaultSource;
  }

  /**
   * Cleanup all connectors
   */
  async destroy(): Promise<void> {
    const cleanupPromises = Array.from(this.connectors.values())
      .filter(connector => connector.destroy)
      .map(connector => connector.destroy!());

    await Promise.all(cleanupPromises);
    this.connectors.clear();
    this.defaultSource = null;
  }
}
