import { NWCService } from './app';

async function exampleUsage() {
  const service = new NWCService();

  try {
    // Start the service
    await service.start();
    console.log('✅ NWC Service started successfully');

    // Add a new client with a specific relay
    const client = await service.addClientWithRelay('wss://relay.getalby.com/v1');
    console.log('✅ New client added:', client.pubkey);

    // Set a spending limit for the client (100,000 sats = 0.001 BTC)
    const limitSet = await service.setClientSpendingLimit(client.pubkey, 100000);
    if (limitSet) {
      console.log('✅ Spending limit set successfully');
    }

    // Get client information
    const clientInfo = service.getClientInfo(client.pubkey);
    console.log('📋 Client info:', {
      pubkey: clientInfo?.pubkey,
      relay: clientInfo?.relay,
      spendingLimit: clientInfo?.spendingLimit,
      createdAt: new Date(clientInfo?.createdAt || 0).toISOString(),
      lastUsed: clientInfo?.lastUsed ? new Date(clientInfo.lastUsed).toISOString() : 'Never'
    });

    // Get relay statistics
    const relayStats = service.getRelayStats();
    console.log('📊 Relay statistics:', relayStats);

    // List all clients
    const allClients = service.getAllClients();
    console.log('👥 All clients:', allClients.length);

    // Example: Regenerate a client (creates new credentials)
    console.log('🔄 Regenerating client...');
    const regeneratedClient = await service.regenerateClient(client.pubkey);
    console.log('✅ Client regenerated with new pubkey:', regeneratedClient.pubkey);

    // Example: Remove a client
    // const removed = await service.removeClient(client.pubkey);
    // console.log('🗑️ Client removed:', removed);

    // Keep the service running
    console.log('🔄 Service is running. Press Ctrl+C to stop...');
    
    // Handle graceful shutdown
    process.on('SIGINT', async () => {
      console.log('\n🛑 Shutting down...');
      await service.stop();
      process.exit(0);
    });

  } catch (error) {
    console.error('❌ Error:', error);
    await service.stop();
    process.exit(1);
  }
}

// Run the example
exampleUsage().catch(console.error);
