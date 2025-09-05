import 'websocket-polyfill'; // required in node.js

import { generateSecretKey, getPublicKey } from 'nostr-tools';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';

const walletServiceSecretKey = bytesToHex(generateSecretKey());
const walletServicePubkey = getPublicKey(hexToBytes(walletServiceSecretKey));

const clientSecretKey = bytesToHex(generateSecretKey());
const clientPubkey = getPublicKey(hexToBytes(clientSecretKey));

const relayUrl = 'wss://relay.getalby.com/v1';

const nwcUrl = `nostr+walletconnect://${walletServicePubkey}?relay=${relayUrl}&secret=${clientSecretKey}`;

console.info('enter this NWC URL in a client: ', nwcUrl);

import { nwc } from '@getalby/sdk';

const walletService = new nwc.NWCWalletService({
  relayUrl,
});

console.info('checking connection to relay');
await walletService.publishWalletServiceInfoEvent(
  walletServiceSecretKey,
  ['get_balance', 'list_transactions'],
  ['payment_received', 'payment_sent', 'hold_invoice_accepted']
);
console.info('published wallet service info event');

const keypair = new nwc.NWCWalletServiceKeyPair(
  walletServiceSecretKey,
  clientPubkey
);

const unsub = await walletService.subscribe(keypair, {
  getBalance: () => { 
    console.log('getBalance');
    return Promise.resolve({
      result: {
        balance: 1000000000,
      },
      error: undefined,
    });
  },

  listTransactions: params => {
    console.log('listTransactions');
    return Promise.resolve({
      result: {
        transactions: [],
        total_count: 0,
      },
      error: undefined,
    });
  },

  // Add error handler for unsupported methods
  onUnsupportedMethod: (method, params) => {
    console.log('❌ Received unsupported method:', method);
    console.log('📥 Request params:', JSON.stringify(params, null, 2));
    const response = {
      result: undefined,
      error: {
        code: 'NOT_IMPLEMENTED',
        message: `Method ${method} is not implemented`,
      },
    };
    console.log(
      '📤 Sending error response:',
      JSON.stringify(response, null, 2)
    );
    return Promise.resolve(response);
  },
});

console.info('Waiting for events...');

// Log when subscription is established
console.log('✅ Subscription established successfully');
process.on('SIGINT', function () {
  console.info('Caught interrupt signal');

  unsub();
  walletService.close();

  process.exit();
});
