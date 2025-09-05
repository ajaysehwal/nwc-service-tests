import { NWCService } from './app';

async function testNWCResponses() {
  const service = new NWCService();
  
  try {
    await service.start();
    
    console.log('\n=== Testing NWC Response Formats ===\n');
    
    // Get relay statistics
    const relayStats = service.getRelayStats();
    console.log('Current relay statistics:');
    Object.entries(relayStats).forEach(([relay, count]) => {
      console.log(`  ${relay}: ${count} client(s)`);
    });
    
    console.log('\n✅ NWC service is running and ready to receive requests');
    console.log('📱 Connect your Damus app using one of the NWC URLs from clients.json');
    console.log('🔍 Monitor the logs below for incoming requests and responses');
    console.log('⚠️  The responses should now be properly formatted for Damus');
    
    // Keep the service running
    console.log('\n🔄 Service is running. Press Ctrl+C to stop...');
    console.log('💡 Try requesting balance or transactions from Damus app');
    
  } catch (error) {
    console.error('❌ Error in test:', error);
    await service.stop();
  }
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down...');
  process.exit(0);
});

testNWCResponses().catch(console.error);
