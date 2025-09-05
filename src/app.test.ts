import { NWCService } from './app';
import { createMockLogger } from './test/setup';

// Mock the logger
jest.mock('./utils/logger', () => ({
  Logger: jest.fn().mockImplementation(() => createMockLogger()),
}));

// Mock file system operations
jest.mock('fs', () => ({
  existsSync: jest.fn(),
  readFileSync: jest.fn(),
  writeFileSync: jest.fn(),
}));

// Mock nostr-tools
jest.mock('nostr-tools', () => ({
  generateSecretKey: jest.fn(() => new Uint8Array(32).fill(1)),
  getPublicKey: jest.fn(() => 'mock-public-key'),
}));

// Mock @getalby/sdk
jest.mock('@getalby/sdk', () => ({
  nwc: {
    NWCWalletService: jest.fn().mockImplementation(() => ({
      publishWalletServiceInfoEvent: jest.fn().mockResolvedValue(undefined),
      subscribe: jest.fn().mockResolvedValue(() => {}),
      close: jest.fn(),
    })),
    NWCWalletServiceKeyPair: jest.fn().mockImplementation(() => ({})),
  },
}));

describe('NWCService', () => {
  let service: NWCService;

  beforeEach(() => {
    service = new NWCService();
  });

  describe('start', () => {
    it('should start the service successfully', async () => {
      // Mock file system to return existing keys and clients
      const fs = require('fs');
      fs.existsSync.mockReturnValue(true);
      fs.readFileSync.mockImplementation((path: string) => {
        if (path.includes('keys.json')) {
          return JSON.stringify({
            sk: 'mock-secret-key',
            pk: 'mock-public-key',
          });
        } else if (path.includes('clients.json')) {
          return JSON.stringify([]);
        }
        return '';
      });

      await expect(service.start()).resolves.not.toThrow();
    });

    it('should handle initialization errors gracefully', async () => {
      // Mock file system to throw error
      const fs = require('fs');
      fs.existsSync.mockReturnValue(true);
      fs.readFileSync.mockImplementation(() => {
        throw new Error('File read failed');
      });

      await expect(service.start()).resolves.not.toThrow();
    });
  });

  describe('stop', () => {
    it('should stop the service successfully', async () => {
      await expect(service.stop()).resolves.not.toThrow();
    });
  });

  describe('client management', () => {
    it('should add a new client', async () => {
      // Mock file system
      const fs = require('fs');
      fs.existsSync.mockReturnValue(true);
      fs.readFileSync.mockImplementation((path: string) => {
        if (path.includes('keys.json')) {
          return JSON.stringify({
            sk: 'mock-secret-key',
            pk: 'mock-public-key',
          });
        } else if (path.includes('clients.json')) {
          return JSON.stringify([]);
        }
        return '';
      });

      await service.start();
      const client = await service.addClient();

      expect(client).toBeDefined();
      expect(client.pubkey).toBeDefined();
      expect(client.relay).toBeDefined();
    });

    it('should set spending limit for a client', async () => {
      // Mock file system
      const fs = require('fs');
      fs.existsSync.mockReturnValue(true);
      fs.readFileSync.mockImplementation((path: string) => {
        if (path.includes('keys.json')) {
          return JSON.stringify({
            sk: 'mock-secret-key',
            pk: 'mock-public-key',
          });
        } else if (path.includes('clients.json')) {
          return JSON.stringify([]);
        }
        return '';
      });

      await service.start();
      const client = await service.addClient();

      const result = await service.setClientSpendingLimit(
        client.pubkey,
        100000
      );
      expect(result).toBe(true);
    });

    it('should reject invalid spending limit', async () => {
      // Mock file system
      const fs = require('fs');
      fs.existsSync.mockReturnValue(true);
      fs.readFileSync.mockImplementation((path: string) => {
        if (path.includes('keys.json')) {
          return JSON.stringify({
            sk: 'mock-secret-key',
            pk: 'mock-public-key',
          });
        } else if (path.includes('clients.json')) {
          return JSON.stringify([]);
        }
        return '';
      });

      await service.start();
      const client = await service.addClient();

      const result = await service.setClientSpendingLimit(client.pubkey, -1000);
      expect(result).toBe(false);
    });
  });
});
