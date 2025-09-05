# NWC Service Tests

A TypeScript Node.js application for Nostr Wallet Connect (NWC) service testing with support for multiple clients and relays. Features modern development practices including nodemon, ESLint, Prettier, and Jest testing.

## Features

- **Nostr Wallet Connect (NWC)**: Full NWC protocol implementation
- **Multiple Relays**: Support for multiple clients connecting to different relays
- **Client Management**: Add, regenerate, and manage multiple NWC clients
- **Mock Wallet Service**: Simulated wallet responses for testing
- **TypeScript**: Modern TypeScript configuration with strict type checking
- **Nodemon**: Hot reloading for development
- **ESLint**: Code linting with TypeScript support
- **Prettier**: Code formatting
- **Jest**: Unit testing with TypeScript support
- **Environment Variables**: dotenv support
- **Logging**: Structured logging utility
- **Error Handling**: Graceful error handling and shutdown

## Project Structure

```
├── src/
│   ├── index.ts          # Application entry point
│   ├── app.ts            # Main NWC service class
│   ├── example-multi-relay.ts  # Example of multiple clients with different relays
│   ├── utils/
│   │   └── logger.ts     # Logging utility
│   └── test/
│       └── setup.ts      # Test configuration
├── package.json          # Dependencies and scripts
├── tsconfig.json         # TypeScript configuration
├── nodemon.json          # Nodemon configuration
├── .eslintrc.js          # ESLint configuration
├── .prettierrc           # Prettier configuration
├── jest.config.js        # Jest configuration
└── .gitignore           # Git ignore rules
```

## NWC Service Overview

This application implements a Nostr Wallet Connect (NWC) service that can handle multiple clients connecting through different relays. Each client gets its own connection to a specific relay, allowing for:

- **Multiple Relay Support**: Clients can connect to different relays (e.g., `wss://relay.getalby.com/v1`, `wss://nos.lol`, `wss://relay.damus.io`)
- **Client Isolation**: Each client operates independently on its assigned relay
- **Dynamic Client Management**: Add new clients with specific relays at runtime
- **Mock Wallet Responses**: Simulated responses for testing NWC client applications

### Supported NWC Methods

The service supports the following NWC methods:
- `get_info` - Get wallet information
- `pay_invoice` - Pay Lightning invoices
- `make_invoice` - Create Lightning invoices
- `get_balance` - Get wallet balance
- `list_transactions` - List transaction history
- `lookup_invoice` - Look up invoice details

### Usage Examples

#### Basic Usage
```bash
# Start the service
npm run dev

# The service will automatically create a default client
# Monitor logs for NWC connection URLs and QR codes
```

#### Multiple Clients with Different Relays
```typescript
import { NWCService } from './src/app';

const service = new NWCService();
await service.start();

// Add client with default relay
const client1 = await service.addClient();

// Add client with specific relay
const client2 = await service.addClient('wss://nos.lol');
const client3 = await service.addClient('wss://relay.damus.io');

// List all clients
const allClients = service.listClients();
```

#### Running the Example
```bash
# Run the multi-relay example
npx ts-node src/example-multi-relay.ts
```

## Getting Started

### Prerequisites

- Node.js (v18 or higher)
- npm or yarn

### Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd nwc-service-tests
```

2. Install dependencies:
```bash
npm install
```

### Development

Start the development server with hot reloading:
```bash
npm run dev
```

### Building

Build the application for production:
```bash
npm run build
```

### Running

Start the production server:
```bash
npm start
```

### Testing

Run tests:
```bash
npm test
```

Run tests in watch mode:
```bash
npm run test:watch
```

### Code Quality

Lint the code:
```bash
npm run lint
```

Fix linting issues:
```bash
npm run lint:fix
```

Format code:
```bash
npm run format
```

Type checking:
```bash
npm run type-check
```

## Available Scripts

- `npm run dev` - Start development server with nodemon
- `npm run build` - Build the application
- `npm start` - Start production server
- `npm test` - Run tests
- `npm run test:watch` - Run tests in watch mode
- `npm run lint` - Lint code
- `npm run lint:fix` - Fix linting issues
- `npm run format` - Format code with Prettier
- `npm run type-check` - Type checking without emitting files
- `npm run clean` - Clean build directory

## Configuration

### Environment Variables

Create a `.env` file in the root directory:

```env
NODE_ENV=development
PORT=3000
```

### TypeScript Configuration

The `tsconfig.json` includes strict type checking and modern ES2022 features.

### ESLint Configuration

ESLint is configured with TypeScript support and Prettier integration.

### Prettier Configuration

Prettier is configured for consistent code formatting across the project.

## Testing

The project uses Jest for testing with TypeScript support. Test files should be named with `.test.ts` or `.spec.ts` extensions.

## Logging

The application includes a structured logging utility (`src/utils/logger.ts`) that provides:

- Different log levels (info, warn, error, debug)
- Timestamp and context information
- Environment-aware debug logging

## Error Handling

The application includes:

- Graceful shutdown handling (SIGTERM, SIGINT)
- Unhandled error catching
- Structured error logging

## Contributing

1. Follow the existing code style (enforced by ESLint and Prettier)
2. Write tests for new features
3. Ensure all tests pass before submitting changes
4. Use the provided logging utility for consistent logging

## License

MIT 