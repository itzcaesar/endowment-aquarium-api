import { createApp } from './app.js';
import { readGameApiConfig } from './config/environment.js';

const config = readGameApiConfig();
const app = await createApp({ config });

let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return;
  closing = true;
  app.log.info({ signal }, 'Shutting down gracefully');
  const forceExit = setTimeout(() => {
    app.log.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 8_000);
  forceExit.unref();
  try {
    await app.close();
    process.exit(0);
  } catch (error) {
    app.log.error({ err: error }, 'Error during shutdown');
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('unhandledRejection', (reason) => {
  app.log.fatal({ err: reason }, 'Unhandled promise rejection');
  void shutdown('unhandledRejection');
});
process.on('uncaughtException', (error) => {
  app.log.fatal({ err: error }, 'Uncaught exception');
  void shutdown('uncaughtException');
});

await app.listen({ port: config.port, host: '0.0.0.0' });
