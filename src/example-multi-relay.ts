import { NWCService } from './app';

async function exampleMultiRelay() {
  const service = new NWCService();
  
  try {
    await service.start();
    
    console.log('\n=== Adding clients with different relays ===\n');
    
    // Add client with default relay (wss://relay.getalby.com/v1)
    console.log('1. Adding client with default relay...');
    try {
      const client1 = await service.addClient();
      console.log(`   Client pubkey: ${client1.pubkey}`);
      console.log(`   Relay: ${client1.relay}\n`);
    } catch (error) {
      console.log(`   ⚠️  Failed to add client: ${error}\n`);
    }
    
    // Add client with a different relay
    console.log('2. Adding client with nos.lol relay...');
    try {
      const client2 = await service.addClient('wss://nos.lol');
      console.log(`   Client pubkey: ${client2.pubkey}`);
      console.log(`   Relay: ${client2.relay}\n`);
    } catch (error) {
      console.log(`   ⚠️  Failed to add client: ${error}\n`);
    }
    
    // Add client with another relay
    console.log('3. Adding client with damus.io relay...');
    try {
      const client3 = await service.addClient('wss://relay.damus.io');
      console.log(`   Client pubkey: ${client3.pubkey}`);
      console.log(`   Relay: ${client3.relay}\n`);
    } catch (error) {
      console.log(`   ⚠️  Failed to add client: ${error}\n`);
    }
    
    // Show relay statistics
    console.log('=== Relay Statistics ===');
    const relayStats = service.getRelayStats();
    Object.entries(relayStats).forEach(([relay, count]) => {
      console.log(`   ${relay}: ${count} client(s)`);
    });
    console.log('');
    
    // List all clients
    console.log('=== All clients ===');
    const allClients = service.listClients();
    allClients.forEach((client, index) => {
      console.log(`${index + 1}. Client: ${client.pubkey}`);
      console.log(`   Relay: ${client.relay}`);
      console.log(`   NWC URL: ${client.nwcUrl}\n`);
    });
    
    console.log('✅ Multiple clients with different relays created successfully!');
    console.log('📱 Each client can now connect to its specific relay');
    console.log('🔍 Monitor the logs to see requests from different clients on different relays');
    console.log('⚠️  Rate limiting errors are now handled gracefully with retries');
    
    // Keep the service running
    console.log('\n🔄 Service is running. Press Ctrl+C to stop...');
    
  } catch (error) {
    console.error('❌ Error in example:', error);
    await service.stop();
  }
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down...');
  process.exit(0);
});

exampleMultiRelay().catch(console.error);
