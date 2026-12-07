import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { connectRedis } from './lib/redis';
import { initSocket } from './lib/socket';
import { prisma } from './lib/prisma';

async function main() {
  await connectRedis();
  const server = http.createServer(createApp());
  initSocket(server);
  server.listen(env.PORT, () => console.log(`DevFlow API listening on http://localhost:${env.PORT}`));

  const shutdown = async () => {
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
main().catch((e) => { console.error(e); process.exit(1); });
