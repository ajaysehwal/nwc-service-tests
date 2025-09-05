#!/usr/bin/env node

const { NWCService } = require('./dist/app');

async function testDamusConnection() {
  console.log('🔌 Testing NWC Service for Damus Compatibility...\n');
  
  const service = new NWCService();
  
  try {
    // Start the service
    await service.start();
    
    console.log('✅ NWC Service started successfully!\n');
    
    // Get the first client (or create one if none exist)
    const clients = service.getAllClients();
    let client;
    
    if (clients.length === 0) {
      console.log('📱 Creating new client for Damus...');
      client = await service.addClient();
    } else {
      client = clients[0];
      console.log('📱 Using existing client for Damus...');
    }
    
    console.log('\n🔗 DAMUS CONNECTION DETAILS:');
    console.log('=====================================');
    console.log(`📋 NWC URL: ${client.nwcUrl}`);
    console.log(`🔑 Wallet Pubkey: ${client.pubkey}`);
    console.log(`🌐 Relay: ${client.relay}`);
    console.log(`⏰ Created: ${new Date(client.createdAt).toLocaleString()}`);
    console.log('=====================================\n');
    
    console.log('📱 INSTRUCTIONS FOR DAMUS:');
    console.log('1. Open Damus app');
    console.log('2. Go to Settings > Lightning > Connect Wallet');
    console.log('3. Scan the QR code above or paste the NWC URL');
    console.log('4. The wallet should connect and show balance/transactions\n');
    
    console.log('🔍 MONITORING LOGS:');
    console.log('Watch the console for incoming requests from Damus...\n');
    
    // Keep the service running
    console.log('⏳ Service is running. Press Ctrl+C to stop.\n');
    
    // Handle graceful shutdown
    process.on('SIGINT', async () => {
      console.log('\n🛑 Shutting down NWC service...');
      await service.stop();
      console.log('✅ Service stopped. Goodbye!');
      process.exit(0);
    });
    
  } catch (error) {
    console.error('❌ Failed to start NWC service:', error);
    process.exit(1);
  }
}

testDamusConnection().catch(console.error);
