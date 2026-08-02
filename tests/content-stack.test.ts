import { ContentStack } from '../src';
import { SFCCConnector } from '../src/connectors/sfcc-connector';
import { RestConnector } from '../src/connectors/rest-connector';

describe('ContentStack', () => {
  let contentStack: ContentStack;

  beforeEach(() => {
    contentStack = new ContentStack();
  });

  afterEach(async () => {
    await contentStack.destroy();
  });

  describe('Connector Management', () => {
    it('should register a connector', () => {
      const mockConnector = {
        name: 'mock',
        initialize: jest.fn(),
        validate: jest.fn(),
        fetch: jest.fn(),
        getSupportedContentTypes: jest.fn().mockReturnValue(['products'])
      };

      contentStack.registerConnector('mock', mockConnector as any);
      
      expect(contentStack.listConnectors()).toContain('mock');
    });

    it('should unregister a connector', () => {
      const mockConnector = {
        name: 'mock',
        initialize: jest.fn(),
        validate: jest.fn(),
        fetch: jest.fn(),
        getSupportedContentTypes: jest.fn()
      };

      contentStack.registerConnector('mock', mockConnector as any);
      expect(contentStack.listConnectors()).toContain('mock');

      contentStack.unregisterConnector('mock');
      expect(contentStack.listConnectors()).not.toContain('mock');
    });

    it('should set first connector as default', () => {
      const mockConnector = {
        name: 'first',
        initialize: jest.fn(),
        validate: jest.fn(),
        fetch: jest.fn(),
        getSupportedContentTypes: jest.fn()
      };

      contentStack.registerConnector('first', mockConnector as any);
      expect(contentStack.getDefaultSource()).toBe('first');
    });

    it('should allow setting custom default source', () => {
      const connector1 = {
        name: 'connector1',
        initialize: jest.fn(),
        validate: jest.fn(),
        fetch: jest.fn(),
        getSupportedContentTypes: jest.fn()
      };

      const connector2 = {
        name: 'connector2',
        initialize: jest.fn(),
        validate: jest.fn(),
        fetch: jest.fn(),
        getSupportedContentTypes: jest.fn()
      };

      contentStack.registerConnector('connector1', connector1 as any);
      contentStack.registerConnector('connector2', connector2 as any);
      
      contentStack.setDefaultSource('connector2');
      expect(contentStack.getDefaultSource()).toBe('connector2');
    });
  });

  describe('Content Operations', () => {
    it('should throw error when getting content without connectors', async () => {
      await expect(
        contentStack.getContent({ contentType: 'products' })
      ).rejects.toThrow('No connectors available for content type');
    });

    it('should fetch content from registered connector', async () => {
      const mockData = [
        { id: '1', name: 'Product 1' },
        { id: '2', name: 'Product 2' }
      ];

      const mockConnector = {
        name: 'mock',
        initialize: jest.fn(),
        validate: jest.fn().mockResolvedValue(true),
        fetch: jest.fn().mockResolvedValue({
          data: mockData,
          total: 2,
          limit: 20,
          offset: 0,
          hasMore: false
        }),
        getSupportedContentTypes: jest.fn().mockReturnValue(['products'])
      };

      contentStack.registerConnector('mock', mockConnector as any);

      const result = await contentStack.getContent({ 
        contentType: 'products',
        limit: 10,
        offset: 0
      });

      expect(result.data).toHaveLength(2);
      expect(result.total).toBe(2);
      expect(mockConnector.fetch).toHaveBeenCalledWith('products', { limit: 10, offset: 0 });
    });
  });

  describe('Health Status', () => {
    it('should return health status for all connectors', async () => {
      const mockConnector = {
        name: 'mock',
        initialize: jest.fn(),
        validate: jest.fn().mockResolvedValue(true),
        fetch: jest.fn(),
        getSupportedContentTypes: jest.fn(),
        getHealthStatus: jest.fn().mockResolvedValue({
          status: 'healthy',
          latency: 50,
          timestamp: new Date()
        })
      };

      contentStack.registerConnector('mock', mockConnector as any);

      const healthStatus = await contentStack.getHealthStatus();
      
      expect(healthStatus.has('mock')).toBe(true);
      expect(healthStatus.get('mock')?.status).toBe('healthy');
    });
  });
});

describe('SFCCConnector', () => {
  let connector: SFCCConnector;

  beforeEach(() => {
    connector = new SFCCConnector();
  });

  afterEach(async () => {
    await connector.destroy?.();
  });

  it('should have correct name', () => {
    expect(connector.name).toBe('sfcc');
  });

  it('should support expected content types', () => {
    const supportedTypes = connector.getSupportedContentTypes();
    
    expect(supportedTypes).toContain('products');
    expect(supportedTypes).toContain('categories');
    expect(supportedTypes).toContain('orders');
    expect(supportedTypes).toContain('customers');
  });

  it('should fail validation without initialization', async () => {
    const isValid = await connector.validate();
    expect(isValid).toBe(false);
  });

  it('should throw error on invalid config', async () => {
    await expect(
      connector.initialize({})
    ).rejects.toThrow('SFCC connector requires clientId, clientSecret, organizationId, and shortCode');
  });
});

describe('RestConnector', () => {
  let connector: RestConnector;

  beforeEach(() => {
    connector = new RestConnector('test-rest');
  });

  afterEach(async () => {
    await connector.destroy?.();
  });

  it('should have correct name', () => {
    expect(connector.name).toBe('test-rest');
  });

  it('should throw error without baseUrl', async () => {
    await expect(
      connector.initialize({})
    ).rejects.toThrow('REST connector requires baseUrl');
  });

  it('should accept valid configuration', async () => {
    await expect(
      connector.initialize({
        baseUrl: 'https://api.example.com',
        auth: {
          type: 'none'
        }
      })
    ).resolves.not.toThrow();
  });

  it('should support configurable endpoints', async () => {
    await connector.initialize({
      baseUrl: 'https://api.example.com',
      auth: { type: 'none' },
      endpoints: {
        products: { path: '/products', method: 'GET' },
        categories: { path: '/categories', method: 'GET' }
      }
    });

    const supportedTypes = connector.getSupportedContentTypes();
    
    expect(supportedTypes).toContain('products');
    expect(supportedTypes).toContain('categories');
  });
});
