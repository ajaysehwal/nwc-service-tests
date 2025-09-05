import 'websocket-polyfill';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { generateSecretKey, getPublicKey } from 'nostr-tools';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import qrcode from 'qrcode-terminal';
import { nwc } from '@getalby/sdk';
import { NWCWalletService } from '@getalby/sdk/dist/nwc/NWCWalletService';
import {
  Nip47GetBalanceResponse,
  Nip47GetInfoResponse,
  Nip47ListTransactionsResponse,
  Nip47LookupInvoiceRequest,
  Nip47MakeInvoiceRequest,
  Nip47PayInvoiceRequest,
  Nip47PayResponse,
  Nip47Transaction,
  Nip47Method,
} from '@getalby/sdk/dist/nwc/types';
import { NWCWalletServiceResponsePromise } from '@getalby/sdk/dist/nwc/NWCWalletServiceRequestHandler';

dotenv.config();

// Configuration
const DEFAULT_RELAY = 'wss://relay.getalby.com/v1'; // Default relay
const MAX_CLIENTS_PER_RELAY = 2; // Limit clients per relay to prevent rate limiting
const KEYS_FILE = path.resolve('keys.json');
const CLIENTS_FILE = path.resolve('clients.json');

// Default relays array - commonly used relays
const DEFAULT_RELAYS = [
  'wss://relay.getalby.com/v1',
  'wss://nos.lol',
  'wss://relay.damus.io',
  'wss://relay.snort.social',
  'wss://nostr.wine',
  'wss://relay.nostr.band',
  'wss://relay.nostr.com',
  'wss://relay.nostrich.land',
  'wss://relay.bitcoin.social',
  'wss://relay.nostr.net',
] as const;

// Type definitions
interface KeyPair {
  sk: string;
  pk: string;
}

interface Client {
  secretKey: string;
  pubkey: string;
  nwcUrl: string;
  relay: string;
  spendingLimit?: number; // Daily spending limit in sats
  createdAt: number; // Timestamp when client was created
  lastUsed?: number; // Last activity timestamp
}

// Relay Service Manager - manages one NWC service per relay
class RelayServiceManager {
  private readonly logger: Logger;
  private relayServices: Map<string, NWCWalletService> = new Map();
  private walletSecretKey: string;
  private clients: Client[] = [];
  private subscriptions: Map<string, () => void> = new Map();

  constructor() {
    this.logger = new Logger('RelayServiceManager');
    this.walletSecretKey = '';
  }

  private loadOrCreateWalletKeys(): KeyPair {
    try {
      if (fs.existsSync(KEYS_FILE)) {
        const fileContent = fs.readFileSync(KEYS_FILE, 'utf-8');
        const keys = JSON.parse(fileContent) as KeyPair;

        if (
          !keys.sk ||
          !keys.pk ||
          typeof keys.sk !== 'string' ||
          typeof keys.pk !== 'string'
        ) {
          throw new Error('Invalid key format in existing keys file');
        }

        this.logger.info('Loaded existing wallet keys');
        return keys;
      }
    } catch (error) {
      this.logger.warn(
        'Failed to load wallet keys, generating new ones:',
        error
      );
    }

    const sk = bytesToHex(generateSecretKey());
    const pk = getPublicKey(hexToBytes(sk));
    const keys: KeyPair = { sk, pk };

    try {
      fs.writeFileSync(KEYS_FILE, JSON.stringify(keys, null, 2));
      this.logger.info('Generated and saved new wallet keys');
    } catch (error) {
      this.logger.error('Failed to save wallet keys:', error);
      throw new Error('Failed to persist wallet keys, check file permissions');
    }

    return keys;
  }

  private loadClients(): Client[] {
    try {
      if (fs.existsSync(CLIENTS_FILE)) {
        const fileContent = fs.readFileSync(CLIENTS_FILE, 'utf-8');
        const parsed = JSON.parse(fileContent);

        // Ensure we have an array
        if (!Array.isArray(parsed)) {
          this.logger.warn(
            'Clients file does not contain an array, starting with none'
          );
          return [];
        }

        const clients = parsed as any[];
        this.logger.info(`Loaded ${clients.length} client(s) from file`);

        // Handle backward compatibility for clients without relay field
        const validClients: Client[] = [];
        for (const client of clients) {
          if (
            client.secretKey &&
            client.pubkey &&
            client.nwcUrl &&
            typeof client.secretKey === 'string' &&
            typeof client.pubkey === 'string' &&
            typeof client.nwcUrl === 'string'
          ) {
            // If relay is not present, extract it from the nwcUrl or use default
            let relay = client.relay;
            if (!relay || typeof relay !== 'string') {
              try {
                // Try to extract relay from nwcUrl
                const url = new URL(
                  client.nwcUrl.replace('nostr+walletconnect://', 'https://')
                );
                relay = url.searchParams.get('relay') || DEFAULT_RELAY;
              } catch {
                relay = DEFAULT_RELAY;
              }
            }

            validClients.push({
              ...client,
              relay,
            });
          }
        }

        return validClients;
      }
    } catch (error) {
      this.logger.warn('Failed to load clients, starting with none:', error);
    }
    return [];
  }

  private saveClients(): void {
    try {
      fs.writeFileSync(CLIENTS_FILE, JSON.stringify(this.clients, null, 2));
      this.logger.info('Saved client connections to file');
    } catch (error) {
      this.logger.error('Failed to save clients:', error);
      throw new Error('Failed to persist clients, check file permissions');
    }
  }

  // Get or create a relay service for a specific relay
  private getOrCreateRelayService(relay: string): NWCWalletService {
    if (!this.relayServices.has(relay)) {
      this.logger.info(`🔌 Creating new relay service for: ${relay}`);
      const relayService = new nwc.NWCWalletService({ relayUrl: relay });
      this.relayServices.set(relay, relayService);
    }
    return this.relayServices.get(relay)!;
  }

  // Get all unique relays from existing clients
  private getUniqueRelays(): string[] {
    return [...new Set(this.clients.map(client => client.relay))];
  }

  // Initialize all relay services
  private async initializeRelayServices(): Promise<void> {
    const uniqueRelays = this.getUniqueRelays();

    for (const relay of uniqueRelays) {
      this.getOrCreateRelayService(relay);
      this.logger.info(`Initialized relay service for: ${relay}`);
    }
  }

  // Publish wallet service info for a specific relay
  private async publishWalletServiceInfoEvent(
    relay: string,
    retryCount = 0
  ): Promise<void> {
    try {
      // Add delay before publishing to avoid rate limiting
      if (retryCount === 0) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }

      const relayService = this.getOrCreateRelayService(relay);
      await relayService.publishWalletServiceInfoEvent(
        this.walletSecretKey,
        [
          'get_info',
          'pay_invoice',
          'make_invoice',
          'get_balance',
          'list_transactions',
          'lookup_invoice',
        ],
        ['payment_received', 'payment_sent']
      );
      this.logger.info(
        `Published wallet service info event on relay: ${relay}`
      );
    } catch (error) {
      this.logger.error(
        `Failed to publish wallet service info event on relay ${relay}:`,
        error
      );

      // Handle rate limiting and connection errors with retry
      if (
        error instanceof Error &&
        (error.message.includes('rate-limited') ||
          error.message.includes('connection'))
      ) {
        this.logger.warn(
          `Rate limited on relay ${relay}, waiting before retry...`
        );
        await this.handleRelayError(relay, error, retryCount);
        if (retryCount < 2) {
          // Reduced retry attempts
          return this.publishWalletServiceInfoEvent(relay, retryCount + 1);
        }
      }

      // For non-retryable errors, just log and continue
      this.logger.warn(
        `Skipping wallet service info event for relay ${relay} due to persistent errors`
      );
    }
  }

  private classifyError(error: unknown): ErrorType {
    if (!(error instanceof Error)) return ErrorType.OTHER;

    const message = error.message.toLowerCase();
    if (message.includes('rate') && message.includes('limit'))
      return ErrorType.RATE_LIMIT;
    if (message.includes('connection') || message.includes('websocket'))
      return ErrorType.CONNECTION;
    if (message.includes('auth') || message.includes('unauthorized'))
      return ErrorType.AUTH;
    if (message.includes('validation') || message.includes('invalid'))
      return ErrorType.VALIDATION;
    if (message.includes('lightning') || message.includes('payment'))
      return ErrorType.LIGHTNING;
    return ErrorType.OTHER;
  }

  private async handleRelayError(
    relay: string,
    error: unknown,
    retryCount = 0
  ): Promise<void> {
    const errorType = this.classifyError(error);
    const maxRetries = errorType === ErrorType.RATE_LIMIT ? 5 : 3;
    const baseDelay = errorType === ErrorType.RATE_LIMIT ? 10000 : 5000;

    if (retryCount >= maxRetries) {
      this.logger.error(
        `Max retries reached for relay ${relay}. Error type: ${errorType}. Giving up.`,
        error
      );
      return;
    }

    const delay = baseDelay * Math.pow(1.5, retryCount); // Less aggressive backoff

    this.logger.warn(
      `${errorType} error on relay ${relay}. Retrying in ${delay / 1000} seconds... (attempt ${retryCount + 1}/${maxRetries})`
    );

    // Wait before retrying
    await new Promise(resolve => setTimeout(resolve, delay));
  }

  private generateNWCUrl(
    walletPubkey: string,
    relay: string,
    secret: string
  ): string {
    const params = new URLSearchParams({
      relay: relay,
      secret: secret,
      version: '1',
    });

    return `nostr+walletconnect://${walletPubkey}?${params.toString()}`;
  }

  // Subscribe to events for a specific client on a specific relay
  private async subscribeToEvents(
    clientPubkey: string,
    relay: string
  ): Promise<void> {
    try {
      // Add delay before subscribing to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 500));

      this.logger.info(
        `🔐 Creating keypair for client: ${clientPubkey} on relay: ${relay}`
      );
      const keypair = new nwc.NWCWalletServiceKeyPair(
        this.walletSecretKey,
        clientPubkey
      );

      const relayService = this.getOrCreateRelayService(relay);

      this.logger.info(
        `📡 Subscribing to events for client: ${clientPubkey} on relay: ${relay}`
      );
      const unsub = await relayService.subscribe(keypair, {
        getInfo: (): NWCWalletServiceResponsePromise<Nip47GetInfoResponse> => {
          this.logger.info(
            `📊 get_info request received for client: ${clientPubkey} on relay: ${relay}`
          );
          return new Promise(async resolve => {
            try {
              // Add small delay to simulate real processing
              await new Promise(r => setTimeout(r, 100));

              const response = {
                result: {
                  methods: [
                    'get_info',
                    'pay_invoice',
                    'make_invoice',
                    'get_balance',
                    'list_transactions',
                    'lookup_invoice',
                  ] as Nip47Method[],
                  alias: 'Test NWC Wallet',
                  color: '#FF6B35',
                  pubkey: this.loadOrCreateWalletKeys().pk,
                  block_height: 850000,
                  block_hash:
                    '000000000000000000026174c56ec7b8f8e87f5bd5f2b01e6ad3c9e86c5b0af4',
                  network: 'bitcoin',
                  version: '1.0.0',
                },
                error: undefined,
              };

              this.logger.info(
                `📊 get_info response sent:`,
                JSON.stringify(response, null, 2)
              );
              resolve(response);
            } catch (error) {
              this.logger.error('Failed to get info:', error);
              resolve({
                result: undefined,
                error: {
                  code: 'INTERNAL',
                  message: `Failed to get info: ${error}`,
                },
              });
            }
          });
        },

        payInvoice: (
          params: Nip47PayInvoiceRequest
        ): NWCWalletServiceResponsePromise<Nip47PayResponse> => {
          this.logger.info(
            `⚡ Paying invoice for client: ${clientPubkey} on relay: ${relay}`
          );
          return new Promise(async resolve => {
            // Input validation
            if (!params.invoice) {
              resolve({
                result: undefined,
                error: {
                  code: 'INVALID_INVOICE',
                  message: 'Invoice is required',
                },
              });
              return;
            }

            if (!ValidationUtils.validateInvoice(params.invoice)) {
              resolve({
                result: undefined,
                error: {
                  code: 'INVALID_INVOICE',
                  message: 'Invalid invoice format',
                },
              });
              return;
            }

            if (
              params.amount &&
              !ValidationUtils.validateAmount(params.amount)
            ) {
              resolve({
                result: undefined,
                error: {
                  code: 'INVALID_AMOUNT',
                  message:
                    'Invalid amount (must be > 0 and <= 100,000,000 sats)',
                },
              });
              return;
            }

            // Check spending limits
            const client = this.clients.find(c => c.pubkey === clientPubkey);
            if (client?.spendingLimit) {
              const amount = params.amount || 0;
              if (amount > client.spendingLimit) {
                resolve({
                  result: undefined,
                  error: {
                    code: 'QUOTA_EXCEEDED',
                    message: `Payment amount ${amount} exceeds daily limit ${client.spendingLimit}`,
                  },
                });
                return;
              }
            }

            try {
              // Add delay to simulate real payment processing
              await new Promise(r => setTimeout(r, 500));

              // TODO: Replace with real Lightning payment implementation
              const preimage =
                `${'0'.repeat(64)}${Math.random().toString(16).slice(2, 10)}`.slice(
                  0,
                  64
                );
              const response = {
                result: {
                  preimage: preimage,
                  fees_paid: 1000, // Fee in millisats
                },
                error: undefined,
              };

              // Update client last used timestamp
              if (client) {
                client.lastUsed = Date.now();
                this.saveClients();
              }

              this.logger.info(
                `⚡ pay_invoice response sent: preimage=${preimage.slice(0, 16)}...`
              );

              resolve(response);
            } catch (error) {
              this.logger.error('Failed to pay invoice:', error);
              resolve({
                result: undefined,
                error: {
                  code: 'PAYMENT_FAILED',
                  message: `Failed to pay invoice: ${error}`,
                },
              });
            }
          });
        },

        getBalance:
          (): NWCWalletServiceResponsePromise<Nip47GetBalanceResponse> => {
            this.logger.info(
              `⚡ Getting balance for client: ${clientPubkey} on relay: ${relay}`
            );
            return new Promise(async resolve => {
              try {
                // Add small delay to simulate real processing
                await new Promise(r => setTimeout(r, 150));

                // Balance should be in millisats (1 sat = 1000 millisats)
                const balanceInSats = 100000; // 100k sats
                const balanceInMillisats = balanceInSats * 1000;

                const response = {
                  result: {
                    balance: balanceInMillisats, // Balance in millisats as per NIP-47
                  },
                  error: undefined,
                };

                this.logger.info(
                  `⚡ get_balance response sent: ${balanceInSats} sats (${balanceInMillisats} msats)`
                );

                // Update client last used timestamp
                const client = this.clients.find(
                  c => c.pubkey === clientPubkey
                );
                if (client) {
                  client.lastUsed = Date.now();
                  this.saveClients();
                }

                resolve(response);
              } catch (error) {
                this.logger.error('Failed to get balance:', error);
                resolve({
                  result: undefined,
                  error: {
                    code: 'INTERNAL',
                    message: `Failed to get balance: ${error}`,
                  },
                });
              }
            });
          },

        makeInvoice: (
          params: Nip47MakeInvoiceRequest
        ): NWCWalletServiceResponsePromise<Nip47Transaction> => {
          this.logger.info(
            `📄 Creating invoice for client: ${clientPubkey} on relay: ${relay}`
          );
          return new Promise(async resolve => {
            // Input validation
            if (
              !params.amount ||
              !ValidationUtils.validateAmount(params.amount)
            ) {
              resolve({
                result: undefined,
                error: {
                  code: 'INVALID_AMOUNT',
                  message:
                    'Invalid amount (must be > 0 and <= 100,000,000 sats)',
                },
              });
              return;
            }

            if (params.description && params.description.length > 1000) {
              resolve({
                result: undefined,
                error: {
                  code: 'INVALID_DESCRIPTION',
                  message: 'Description too long (max 1000 characters)',
                },
              });
              return;
            }

            try {
              // Add delay to simulate real invoice creation
              await new Promise(r => setTimeout(r, 300));

              // TODO: Replace with real Lightning invoice creation
              const paymentHash =
                `${'0'.repeat(64)}${Math.random().toString(16).slice(2, 10)}`.slice(
                  0,
                  64
                );
              const amountMillisats = params.amount * 1000; // Convert to millisats

              const mockTransaction: Nip47Transaction = {
                type: 'incoming',
                state: 'pending',
                invoice: `lnbc${params.amount}u1pseqk3npp5${paymentHash.slice(0, 52)}abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnop`,
                description: params.description || 'Test invoice',
                description_hash: '',
                preimage: '',
                payment_hash: paymentHash,
                amount: amountMillisats, // Amount in millisats
                fees_paid: 0,
                settled_at: 0,
                created_at: Math.floor(Date.now() / 1000),
                expires_at: Math.floor(Date.now() / 1000) + 3600, // 1 hour expiry
              };

              // Update client last used timestamp
              const client = this.clients.find(c => c.pubkey === clientPubkey);
              if (client) {
                client.lastUsed = Date.now();
                this.saveClients();
              }

              this.logger.info(
                `📄 make_invoice response sent: ${params.amount} sats (${amountMillisats} msats)`
              );

              resolve({
                result: mockTransaction,
                error: undefined,
              });
            } catch (error) {
              this.logger.error('Failed to create invoice:', error);
              resolve({
                result: undefined,
                error: {
                  code: 'INTERNAL',
                  message: `Failed to create invoice: ${error}`,
                },
              });
            }
          });
        },

        listTransactions:
          (): NWCWalletServiceResponsePromise<Nip47ListTransactionsResponse> => {
            this.logger.info(
              `📋 Listing transactions for client: ${clientPubkey} on relay: ${relay}`
            );
            return new Promise(async resolve => {
              try {
                // Add small delay to simulate real processing
                await new Promise(r => setTimeout(r, 200));

                // Create some sample transactions to show in Damus
                const now = Math.floor(Date.now() / 1000);
                const mockTransactions: Nip47Transaction[] = [
                  {
                    type: 'incoming',
                    state: 'settled',
                    invoice:
                      'lnbc50u1pseqk3npp5abc123def456ghi789jkl012mno345pqr678stu901vwx234yz567890abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnop',
                    description: 'Test payment received',
                    description_hash: '',
                    preimage:
                      '1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
                    payment_hash:
                      'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
                    amount: 50000, // 50k millisats
                    fees_paid: 0,
                    settled_at: now - 3600, // 1 hour ago
                    created_at: now - 7200, // 2 hours ago
                    expires_at: now + 3600, // 1 hour from now
                  },
                  {
                    type: 'outgoing',
                    state: 'settled',
                    invoice:
                      'lnbc25u1pseqk3npp5def456ghi789jkl012mno345pqr678stu901vwx234yz567890abc123defghijklmnopqrstuvwxyz1234567890abcdefghijklmnop',
                    description: 'Test payment sent',
                    description_hash: '',
                    preimage:
                      'fedcba0987654321fedcba0987654321fedcba0987654321fedcba0987654321',
                    payment_hash:
                      'fedcba0987654321fedcba0987654321fedcba0987654321fedcba0987654321',
                    amount: 25000, // 25k millisats
                    fees_paid: 1000, // 1k millisats fee
                    settled_at: now - 1800, // 30 minutes ago
                    created_at: now - 3600, // 1 hour ago
                    expires_at: now + 3600, // 1 hour from now
                  },
                ];

                const response = {
                  result: {
                    transactions: mockTransactions,
                    total_count: mockTransactions.length,
                  },
                  error: undefined,
                };

                this.logger.info(
                  `📋 list_transactions response sent: ${mockTransactions.length} transactions`
                );

                // Update client last used timestamp
                const client = this.clients.find(
                  c => c.pubkey === clientPubkey
                );
                if (client) {
                  client.lastUsed = Date.now();
                  this.saveClients();
                }

                resolve(response);
              } catch (error) {
                this.logger.error('Failed to list transactions:', error);
                resolve({
                  result: undefined,
                  error: {
                    code: 'INTERNAL',
                    message: `Failed to list transactions: ${error}`,
                  },
                });
              }
            });
          },

        lookupInvoice: (
          params: Nip47LookupInvoiceRequest
        ): NWCWalletServiceResponsePromise<Nip47Transaction> => {
          this.logger.info(
            `🔍 Looking up invoice for client: ${clientPubkey} on relay: ${relay}`
          );
          return new Promise(async resolve => {
            // Input validation
            if (!params.invoice && !params.payment_hash) {
              resolve({
                result: undefined,
                error: {
                  code: 'INVALID_REQUEST',
                  message: 'Either invoice or payment_hash is required',
                },
              });
              return;
            }

            if (
              params.invoice &&
              !ValidationUtils.validateInvoice(params.invoice)
            ) {
              resolve({
                result: undefined,
                error: {
                  code: 'INVALID_INVOICE',
                  message: 'Invalid invoice format',
                },
              });
              return;
            }

            if (
              params.payment_hash &&
              !ValidationUtils.validatePaymentHash(params.payment_hash)
            ) {
              resolve({
                result: undefined,
                error: {
                  code: 'INVALID_PAYMENT_HASH',
                  message: 'Invalid payment hash format',
                },
              });
              return;
            }

            try {
              // Add delay to simulate real lookup
              await new Promise(r => setTimeout(r, 100));

              // TODO: Replace with real Lightning invoice lookup
              const mockTransaction: Nip47Transaction = {
                type: 'incoming',
                state: 'settled',
                invoice:
                  params.invoice ||
                  'lnbc1000u1pseqk3npp5abc123def456ghi789jkl012mno345pqr678stu901vwx234yz567890abcdefghijklmnopqrstuvwxyz1234567890abcdefghijklmnop',
                description: 'Test invoice lookup',
                description_hash: '',
                preimage:
                  '1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
                payment_hash:
                  params.payment_hash ||
                  'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
                amount: 1000000, // 1k sats in millisats
                fees_paid: 0,
                settled_at: Math.floor(Date.now() / 1000),
                created_at: Math.floor(Date.now() / 1000) - 3600,
                expires_at: Math.floor(Date.now() / 1000) + 3600,
              };

              // Update client last used timestamp
              const client = this.clients.find(c => c.pubkey === clientPubkey);
              if (client) {
                client.lastUsed = Date.now();
                this.saveClients();
              }

              this.logger.info(
                `🔍 lookup_invoice response sent: ${mockTransaction.amount} msats`
              );

              resolve({
                result: mockTransaction,
                error: undefined,
              });
            } catch (error) {
              this.logger.error('Failed to lookup invoice:', error);
              resolve({
                result: undefined,
                error: {
                  code: 'INTERNAL',
                  message: `Failed to lookup invoice: ${error}`,
                },
              });
            }
          });
        },
      });

      this.subscriptions.set(clientPubkey, unsub);
      this.logger.info(
        `✅ Subscribed to events for client: ${clientPubkey} on relay: ${relay}`
      );
    } catch (error) {
      this.logger.error(
        `Failed to subscribe to events for client ${clientPubkey} on relay ${relay}:`,
        error
      );

      // Handle rate limiting and connection errors with retry
      if (
        error instanceof Error &&
        (error.message.includes('rate-limited') ||
          error.message.includes('connection'))
      ) {
        this.logger.warn(
          `Rate limited on relay ${relay}, waiting before retry...`
        );
        await this.handleRelayError(relay, error);
        // Don't throw the error, just log it and continue
        this.logger.warn(
          `Skipping subscription for client ${clientPubkey} on relay ${relay} due to persistent errors`
        );
        return;
      }

      // For other errors, log and continue
      this.logger.error(
        `Non-retryable error for client ${clientPubkey} on relay ${relay}:`,
        error
      );
    }
  }

  async start(): Promise<void> {
    this.logger.info('Starting Relay Service Manager...');

    try {
      this.walletSecretKey = this.loadOrCreateWalletKeys().sk;
      this.clients = this.loadClients();

      // Initialize relay services for all unique relays
      await this.initializeRelayServices();

      // Publish wallet service info events for each unique relay with delays
      const uniqueRelays = this.getUniqueRelays();

      for (const relay of uniqueRelays) {
        await this.publishWalletServiceInfoEvent(relay);
        // Add delay between relay operations to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 2000));
      }

      // Add longer delay before subscribing to events
      await new Promise(resolve => setTimeout(resolve, 3000));

      // Subscribe to events for existing clients with delays
      for (const client of this.clients) {
        await this.subscribeToEvents(client.pubkey, client.relay);
        this.logger.info(
          `Re-subscribed to events for client: ${client.pubkey} on relay: ${client.relay}`
        );
        // Add delay between client subscriptions
        await new Promise(resolve => setTimeout(resolve, 1000));
      }

      // Only create a new client if none exist and we're not in a rate-limited state
      if (this.clients.length === 0) {
        this.logger.info('No existing clients found, creating new client...');
        await this.addClient();
      } else {
        this.logger.info(`Found ${this.clients.length} existing client(s)`);
      }

      this.logger.info(
        'Relay Service Manager initialized and waiting for events...'
      );
      this.logger.info('🔍 Monitor logs for incoming client requests...');
    } catch (error) {
      this.logger.error('Failed to start Relay Service Manager:', error);
      throw error;
    }
  }

  async addClient(relay?: string): Promise<Client> {
    const clientRelay = relay || DEFAULT_RELAYS[0];
    console.log('RelayServiceManager constructor', this.relayServices);

    // Check if we've reached the limit for this relay
    const clientsOnRelay = this.clients.filter(
      client => client.relay === clientRelay
    ).length;
    if (clientsOnRelay >= MAX_CLIENTS_PER_RELAY) {
      throw new Error(
        `Maximum number of clients (${MAX_CLIENTS_PER_RELAY}) reached for relay ${clientRelay}. ` +
          `Consider using a different relay or removing existing clients.`
      );
    }

    const clientSecretKey = bytesToHex(generateSecretKey());
    const clientPubkey = getPublicKey(hexToBytes(clientSecretKey));
    const nwcUrl = this.generateNWCUrl(
      this.loadOrCreateWalletKeys().pk,
      clientRelay,
      clientSecretKey
    );

    const client: Client = {
      secretKey: clientSecretKey,
      pubkey: clientPubkey,
      nwcUrl,
      relay: clientRelay,
      createdAt: Date.now(),
    };
    this.clients.push(client);
    this.saveClients();

    this.logger.info('🔗 New client added:');
    console.info(nwcUrl);
    this.logger.info('📋 Connection details:');
    this.logger.info(
      `   - Wallet Service Pubkey: ${this.loadOrCreateWalletKeys().pk}`
    );
    this.logger.info(`   - Client Pubkey: ${clientPubkey}`);
    this.logger.info(`   - Relay: ${clientRelay}`);
    qrcode.generate(nwcUrl, { small: true });

    await this.subscribeToEvents(clientPubkey, clientRelay);
    return client;
  }

  async regenerateClient(clientPubkey: string): Promise<Client> {
    this.logger.info(`🔄 Regenerating client: ${clientPubkey}`);

    // Find existing client
    const existingClientIndex = this.clients.findIndex(
      c => c.pubkey === clientPubkey
    );
    if (existingClientIndex === -1) {
      throw new Error(`Client ${clientPubkey} not found`);
    }

    const existingClient = this.clients[existingClientIndex]!;
    const clientRelay = existingClient.relay;

    // Generate completely new client credentials
    const clientSecretKey = bytesToHex(generateSecretKey());
    const newClientPubkey = getPublicKey(hexToBytes(clientSecretKey)); // Generate new pubkey

    const nwcUrl = this.generateNWCUrl(
      this.loadOrCreateWalletKeys().pk,
      clientRelay,
      clientSecretKey
    );

    const updatedClient: Client = {
      secretKey: clientSecretKey,
      pubkey: newClientPubkey, // Use new pubkey
      nwcUrl,
      relay: clientRelay,
      createdAt: Date.now(), // New creation time for regenerated client
    };

    // Unsubscribe old client
    const unsub = this.subscriptions.get(clientPubkey);
    if (unsub) {
      unsub();
      this.subscriptions.delete(clientPubkey);
      this.logger.info(
        `Unsubscribed from events for old client: ${clientPubkey}`
      );
    }

    // Update client
    this.clients[existingClientIndex] = updatedClient;
    this.saveClients();

    this.logger.info('🔄 Client regenerated:');
    console.info(nwcUrl);
    this.logger.info('📋 Updated connection details:');
    this.logger.info(
      `   - Wallet Service Pubkey: ${this.loadOrCreateWalletKeys().pk}`
    );
    this.logger.info(`   - New Client Pubkey: ${newClientPubkey}`);
    this.logger.info(`   - Relay: ${clientRelay}`);
    qrcode.generate(nwcUrl, { small: true });

    // Subscribe to events for new client
    await this.subscribeToEvents(newClientPubkey, clientRelay);
    return updatedClient;
  }

  async stop(): Promise<void> {
    this.logger.info('Stopping Relay Service Manager...');
    try {
      // Cleanup subscriptions with timeout and error handling
      const cleanupPromises = Array.from(this.subscriptions.entries()).map(
        async ([clientPubkey, unsub]) => {
          try {
            await Promise.race([
              new Promise<void>(resolve => {
                unsub();
                resolve();
              }),
              new Promise<void>((_, reject) =>
                setTimeout(() => reject(new Error('Cleanup timeout')), 5000)
              ),
            ]);
            this.logger.info(`Cleaned up subscription for ${clientPubkey}`);
          } catch (error) {
            this.logger.error(
              `Failed to cleanup subscription for ${clientPubkey}:`,
              error
            );
          }
        }
      );

      await Promise.allSettled(cleanupPromises);
      this.subscriptions.clear();

      // Close all relay services
      for (const [relay, relayService] of this.relayServices) {
        try {
          relayService.close();
          this.logger.info(`Closed relay service for: ${relay}`);
        } catch (error) {
          this.logger.error(
            `Failed to close relay service for ${relay}:`,
            error
          );
        }
      }
      this.relayServices.clear();

      this.logger.info('Relay Service Manager stopped successfully');
    } catch (error) {
      this.logger.error('Error stopping Relay Service Manager:', error);
    }
  }

  async reconnect(): Promise<void> {
    this.logger.info('Attempting to reconnect to relays...');
    await this.stop();

    // Recreate relay services for all relays
    const uniqueRelays = this.getUniqueRelays();
    for (const relay of uniqueRelays) {
      this.getOrCreateRelayService(relay);
    }

    await this.start();
  }

  // Add method to list all clients with their relay information
  listClients(): Client[] {
    return this.clients.map(client => ({
      ...client,
      nwcUrl: client.nwcUrl, // Keep the full URL for display
    }));
  }

  // Add method to add client with specific relay
  async addClientWithRelay(relay: string): Promise<Client> {
    return this.addClient(relay);
  }

  // Add method to remove a client
  async removeClient(clientPubkey: string): Promise<boolean> {
    const clientIndex = this.clients.findIndex(
      client => client.pubkey === clientPubkey
    );
    if (clientIndex === -1) {
      this.logger.warn(`Client ${clientPubkey} not found`);
      return false;
    }

    const client = this.clients[clientIndex]!;

    // Unsubscribe from events
    const unsub = this.subscriptions.get(clientPubkey);
    if (unsub) {
      unsub();
      this.subscriptions.delete(clientPubkey);
      this.logger.info(`Unsubscribed from events for client: ${clientPubkey}`);
    }

    // Remove client from list
    this.clients.splice(clientIndex, 1);
    this.saveClients();

    this.logger.info(
      `Removed client ${clientPubkey} from relay ${client.relay}`
    );
    return true;
  }

  // Add method to get relay statistics
  getRelayStats(): Record<string, number> {
    const stats: Record<string, number> = {};
    for (const client of this.clients) {
      stats[client.relay] = (stats[client.relay] || 0) + 1;
    }
    return stats;
  }

  // Add method to set spending limit for a client
  async setClientSpendingLimit(
    clientPubkey: string,
    spendingLimit: number
  ): Promise<boolean> {
    const client = this.clients.find(c => c.pubkey === clientPubkey);
    if (!client) {
      this.logger.warn(`Client ${clientPubkey} not found`);
      return false;
    }

    if (!ValidationUtils.validateAmount(spendingLimit)) {
      this.logger.error(`Invalid spending limit: ${spendingLimit}`);
      return false;
    }

    client.spendingLimit = spendingLimit;
    this.saveClients();
    this.logger.info(
      `Set spending limit for client ${clientPubkey} to ${spendingLimit} sats`
    );
    return true;
  }

  // Add method to get client information
  getClientInfo(clientPubkey: string): Client | undefined {
    return this.clients.find(c => c.pubkey === clientPubkey);
  }

  // Add method to get all clients with their information
  getAllClients(): Client[] {
    return this.clients.map(client => ({
      ...client,
      nwcUrl: client.nwcUrl,
    }));
  }

  // Get relay service for a specific relay
  getRelayService(relay: string): NWCWalletService | undefined {
    return this.relayServices.get(relay);
  }

  // Get all active relay services
  getAllRelayServices(): Map<string, NWCWalletService> {
    return new Map(this.relayServices);
  }

  // Get default relays array
  getDefaultRelays(): readonly string[] {
    return DEFAULT_RELAYS;
  }

  // Get a random default relay (useful for load balancing)
  getRandomDefaultRelay(): string {
    const randomIndex = Math.floor(Math.random() * DEFAULT_RELAYS.length);
    return DEFAULT_RELAYS[randomIndex] || DEFAULT_RELAYS[0];
  }

  // Get next available relay from default relays (round-robin)
  getNextAvailableRelay(): string {
    const usedRelays = new Set(this.clients.map(client => client.relay));

    // Find first unused default relay
    for (const relay of DEFAULT_RELAYS) {
      if (!usedRelays.has(relay)) {
        return relay;
      }
    }

    // If all default relays are used, return the one with least clients
    const relayStats = this.getRelayStats();
    let leastUsedRelay: string = DEFAULT_RELAYS[0];
    let minClients = relayStats[leastUsedRelay] || 0;

    for (const relay of DEFAULT_RELAYS) {
      const clientCount = relayStats[relay] || 0;
      if (clientCount < minClients) {
        minClients = clientCount;
        leastUsedRelay = relay;
      }
    }

    return leastUsedRelay;
  }

  // Add client to next available relay
  async addClientToNextAvailableRelay(): Promise<Client> {
    const nextRelay = this.getNextAvailableRelay();
    return this.addClient(nextRelay);
  }

  // Check if a relay is in the default relays list
  isDefaultRelay(relay: string): boolean {
    return (DEFAULT_RELAYS as readonly string[]).includes(relay);
  }

  // Get relay information including client count and status
  getRelayInfo(relay: string): {
    relay: string;
    clientCount: number;
    isDefault: boolean;
    isActive: boolean;
  } {
    const clientCount = this.clients.filter(
      client => client.relay === relay
    ).length;
    const isDefault = this.isDefaultRelay(relay);
    const isActive = this.relayServices.has(relay);

    return {
      relay,
      clientCount,
      isDefault,
      isActive,
    };
  }

  // Get all relay information
  getAllRelayInfo(): Array<{
    relay: string;
    clientCount: number;
    isDefault: boolean;
    isActive: boolean;
  }> {
    const allRelays = new Set([
      ...DEFAULT_RELAYS,
      ...this.clients.map(client => client.relay),
    ]);

    return Array.from(allRelays).map(relay => this.getRelayInfo(relay));
  }
}

// Input validation utilities
class ValidationUtils {
  static validateInvoice(invoice: string): boolean {
    if (!invoice || typeof invoice !== 'string') return false;
    return (
      invoice.startsWith('lnbc') ||
      invoice.startsWith('lntb') ||
      invoice.startsWith('lnbcrt')
    );
  }

  static validateAmount(amount: number): boolean {
    return amount > 0 && amount <= 100000000; // Max 1 BTC in sats
  }

  static validatePaymentHash(hash: string): boolean {
    if (!hash || typeof hash !== 'string') return false;
    return /^[a-fA-F0-9]{64}$/.test(hash); // 64 character hex string
  }

  static validateRelayUrl(relay: string): boolean {
    try {
      const url = new URL(relay);
      return url.protocol === 'wss:' || url.protocol === 'ws:';
    } catch {
      return false;
    }
  }
}

// Error classification
enum ErrorType {
  RATE_LIMIT = 'rate_limit',
  CONNECTION = 'connection',
  AUTH = 'auth',
  VALIDATION = 'validation',
  LIGHTNING = 'lightning',
  OTHER = 'other',
}

// Logger implementation
class Logger {
  constructor(private readonly context: string) {}

  info(message: string, ...args: unknown[]): void {
    console.log(
      `[${new Date().toISOString()}] [INFO] [${this.context}] ${message}`,
      ...args
    );
  }

  error(message: string, error?: unknown): void {
    console.error(
      `[${new Date().toISOString()}] [ERROR] [${this.context}] ${message}`,
      error
    );
  }

  warn(message: string, ...args: unknown[]): void {
    console.warn(
      `[${new Date().toISOString()}] [WARN] [${this.context}] ${message}`,
      ...args
    );
  }
}

// Main NWC Service class that uses the Relay Service Manager
export class NWCService {
  private readonly logger: Logger;
  private relayManager: RelayServiceManager;

  constructor() {
    this.logger = new Logger('NWCService');
    this.logger.info(
      `🔌 Initializing NWC service with relay-based architecture`
    );
    this.relayManager = new RelayServiceManager();
  }

  async start(): Promise<void> {
    await this.relayManager.start();
  }

  async stop(): Promise<void> {
    await this.relayManager.stop();
  }

  async addClient(relay?: string): Promise<Client> {
    return this.relayManager.addClient(relay);
  }

  async regenerateClient(clientPubkey: string): Promise<Client> {
    return this.relayManager.regenerateClient(clientPubkey);
  }

  async reconnect(): Promise<void> {
    await this.relayManager.reconnect();
  }

  listClients(): Client[] {
    return this.relayManager.listClients();
  }

  async addClientWithRelay(relay: string): Promise<Client> {
    return this.relayManager.addClientWithRelay(relay);
  }

  async removeClient(clientPubkey: string): Promise<boolean> {
    return this.relayManager.removeClient(clientPubkey);
  }

  getRelayStats(): Record<string, number> {
    return this.relayManager.getRelayStats();
  }

  async setClientSpendingLimit(
    clientPubkey: string,
    spendingLimit: number
  ): Promise<boolean> {
    return this.relayManager.setClientSpendingLimit(
      clientPubkey,
      spendingLimit
    );
  }

  getClientInfo(clientPubkey: string): Client | undefined {
    return this.relayManager.getClientInfo(clientPubkey);
  }

  getAllClients(): Client[] {
    return this.relayManager.getAllClients();
  }

  // Get relay service for a specific relay
  getRelayService(relay: string): NWCWalletService | undefined {
    return this.relayManager.getRelayService(relay);
  }

  // Get all active relay services
  getAllRelayServices(): Map<string, NWCWalletService> {
    return this.relayManager.getAllRelayServices();
  }

  // Get default relays array
  getDefaultRelays(): readonly string[] {
    return this.relayManager.getDefaultRelays();
  }

  // Get a random default relay (useful for load balancing)
  getRandomDefaultRelay(): string {
    return this.relayManager.getRandomDefaultRelay();
  }

  // Get next available relay from default relays (round-robin)
  getNextAvailableRelay(): string {
    return this.relayManager.getNextAvailableRelay();
  }

  // Add client to next available relay
  async addClientToNextAvailableRelay(): Promise<Client> {
    return this.relayManager.addClientToNextAvailableRelay();
  }

  // Check if a relay is in the default relays list
  isDefaultRelay(relay: string): boolean {
    return this.relayManager.isDefaultRelay(relay);
  }

  // Get relay information including client count and status
  getRelayInfo(relay: string): {
    relay: string;
    clientCount: number;
    isDefault: boolean;
    isActive: boolean;
  } {
    return this.relayManager.getRelayInfo(relay);
  }

  // Get all relay information
  getAllRelayInfo(): Array<{
    relay: string;
    clientCount: number;
    isDefault: boolean;
    isActive: boolean;
  }> {
    return this.relayManager.getAllRelayInfo();
  }
}

// Main function
async function main(): Promise<void> {
  const service = new NWCService();

  try {
    await service.start();

    process.on('SIGINT', async () => {
      console.info('\nCaught interrupt signal');
      try {
        await service.stop();
        process.exit(0);
      } catch (error) {
        console.error('Error during shutdown:', error);
        process.exit(1);
      }
    });

    process.on('SIGTERM', async () => {
      console.info('\nCaught terminate signal');
      try {
        await service.stop();
        process.exit(0);
      } catch (error) {
        console.error('Error during shutdown:', error);
        process.exit(1);
      }
    });

    // Example: Add a new client dynamically
    // await service.addClient();
  } catch (error) {
    console.error('Failed to start NWC service:', error);
    process.exit(1);
  }
}

process.on('unhandledRejection', async (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

process.on('uncaughtException', async error => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

main().catch(error => {
  console.error('Fatal error in main:', error);
  process.exit(1);
});
