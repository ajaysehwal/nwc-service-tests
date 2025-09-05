#!/usr/bin/env node

const { NWCService } = require('./dist/app');

async function testSimple() {
  console.log('🔌 Starting NWC Service (Simple Mode)...\n');
  
  const service = new NWCService();
  
  try {
    // Start the service
    await service.start();
    
    console.log('✅ NWC Service started successfully!\n');
    
    // Get existing clients or create one
    const clients = service.getAllClients();
    
    if (clients.length > 0) {
      const client = clients[0];
      console.log('📱 Using existing client:');
      console.log(`   Pubkey: ${client.pubkey}`);
      console.log(`   Relay: ${client.relay}`);
      console.log(`   Created: ${new Date(client.createdAt).toLocaleString()}`);
      console.log(`   NWC URL: ${client.nwcUrl}`);
    } else {
      console.log('📱 No existing clients found.');
      console.log('   The service is ready to accept new connections.');
    }
    
    console.log('\n🔍 MONITORING:');
    console.log('Watch the console for incoming requests...');
    console.log('Press Ctrl+C to stop.\n');
    
    // Handle graceful shutdown
    process.on('SIGINT', async () => {
      console.log('\n🛑 Shutting down...');
      await service.stop();
      console.log('✅ Service stopped. Goodbye!');
      process.exit(0);
    });
    
  } catch (error) {
    console.error('❌ Failed to start service:', error);
    process.exit(1);
  }
}

testSimple().catch(console.error);
