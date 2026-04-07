'use strict';

/**
 * When REDIS_URL is set: connects Redis, attaches Socket.IO Redis adapter for multi-node broadcast.
 * Invokes onSendCommandReady(sendCommand) so callers can build per-limiter RedisStore instances.
 */
async function setupRedisScaling(io, onSendCommandReady) {
  const redisUrl = process.env.REDIS_URL && String(process.env.REDIS_URL).trim();
  if (!redisUrl) {
    return false;
  }

  const { createClient } = require('redis');
  const { createAdapter } = require('@socket.io/redis-adapter');

  const pubClient = createClient({ url: redisUrl });
  const subClient = pubClient.duplicate();

  await Promise.all([pubClient.connect(), subClient.connect()]);

  io.adapter(createAdapter(pubClient, subClient));

  const sendCommand = (...args) => pubClient.sendCommand(args);
  onSendCommandReady(sendCommand);

  if (process.env.NODE_ENV !== 'test') {
    console.log('Redis scaling: Socket.IO cluster adapter enabled; API rate limits use Redis');
  }

  return true;
}

module.exports = { setupRedisScaling };
