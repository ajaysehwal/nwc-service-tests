import fs from 'fs';
import path from 'path';

const CLIENTS_FILE = path.resolve('clients.json');

interface Client {
  secretKey: string;
  pubkey: string;
  nwcUrl: string;
  relay: string;
}

function cleanupClients() {
  try {
    if (!fs.existsSync(CLIENTS_FILE)) {
      console.log('No clients.json file found. Nothing to clean up.');
      return;
    }

    const fileContent = fs.readFileSync(CLIENTS_FILE, 'utf-8');
    const clients = JSON.parse(fileContent) as Client[];

    console.log(`Found ${clients.length} clients in the file.`);

    // Group clients by relay
    const clientsByRelay: Record<string, Client[]> = {};
    for (const client of clients) {
      if (!clientsByRelay[client.relay]) {
        clientsByRelay[client.relay] = [];
      }
      clientsByRelay[client.relay]!.push(client);
    }

    console.log('\nCurrent clients per relay:');
    Object.entries(clientsByRelay).forEach(([relay, relayClients]) => {
      console.log(`  ${relay}: ${relayClients.length} clients`);
    });

    // Keep only 2 clients per relay (to prevent rate limiting)
    const cleanedClients: Client[] = [];
    Object.entries(clientsByRelay).forEach(([relay, relayClients]) => {
      const clientsToKeep = relayClients.slice(0, 2); // Keep only first 2
      cleanedClients.push(...clientsToKeep);
      console.log(`  Keeping ${clientsToKeep.length} clients for ${relay}`);
    });

    // Save the cleaned clients
    fs.writeFileSync(CLIENTS_FILE, JSON.stringify(cleanedClients, null, 2));

    console.log(
      `\n✅ Cleaned up clients. Now have ${cleanedClients.length} clients total.`
    );
    console.log('This should help prevent rate limiting errors.');
  } catch (error) {
    console.error('❌ Error cleaning up clients:', error);
  }
}

cleanupClients();
