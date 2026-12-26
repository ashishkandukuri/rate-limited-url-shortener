import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';

import {
  redisClient,
  connectRedis,
  disconnectRedis,
} from '../../src/config/redis.js';
import { SLIDING_WINDOW_SCRIPT } from '../../src/services/sliding-window.script.js';
import {
  verifyTestRedis,
  deleteRedisKeysByPattern,
} from '../helpers/test-env.js';

const KEY_PREFIX = 'rate-limit:test-suite:';

async function getRedisNowMs(): Promise<number> {
  const redisTime = (await redisClient.sendCommand(['TIME'])) as [
    string,
    string,
  ];
  return Number(redisTime[0]) * 1000 + Math.floor(Number(redisTime[1]) / 1000);
}

describe('Redis Sliding-Window Lua Script Integration Tests', () => {
  beforeAll(async () => {
    await verifyTestRedis();
    await connectRedis();
  });

  afterEach(async () => {
    await deleteRedisKeysByPattern(`${KEY_PREFIX}*`);
  });

  afterAll(async () => {
    await deleteRedisKeysByPattern(`${KEY_PREFIX}*`);
    await disconnectRedis();
  });

  it('should allow requests within limit and reject requests exceeding limit', async () => {
    const key = `${KEY_PREFIX}${randomUUID()}`;

    const r1 = (await redisClient.eval(SLIDING_WINDOW_SCRIPT, {
      keys: [key],
      arguments: ['60000', '2', randomUUID()],
    })) as number[];
    expect(r1[0]).toBe(1);
    expect(r1[1]).toBe(1);
    expect(r1[3]).toBe(0);

    const r2 = (await redisClient.eval(SLIDING_WINDOW_SCRIPT, {
      keys: [key],
      arguments: ['60000', '2', randomUUID()],
    })) as number[];
    expect(r2[0]).toBe(1);
    expect(r2[1]).toBe(2);

    const r3 = (await redisClient.eval(SLIDING_WINDOW_SCRIPT, {
      keys: [key],
      arguments: ['60000', '2', randomUUID()],
    })) as number[];
    expect(r3[0]).toBe(0);
    expect(r3[1]).toBe(2);
    expect(r3[3]).toBeGreaterThan(0);
  });

  it('should prune expired entries outside the sliding window', async () => {
    const key = `${KEY_PREFIX}${randomUUID()}`;
    const nowMs = await getRedisNowMs();

    // Seed two requests older than the 10s window
    await redisClient.zAdd(key, [
      { score: nowMs - 15_000, value: 'old-1' },
      { score: nowMs - 12_000, value: 'old-2' },
    ]);

    const result = (await redisClient.eval(SLIDING_WINDOW_SCRIPT, {
      keys: [key],
      arguments: ['10000', '2', randomUUID()],
    })) as number[];

    expect(result[0]).toBe(1);
    expect(result[1]).toBe(1);
  });

  it('should maintain independent limits for distinct client keys', async () => {
    const keyA = `${KEY_PREFIX}client-a-${randomUUID()}`;
    const keyB = `${KEY_PREFIX}client-b-${randomUUID()}`;

    await redisClient.eval(SLIDING_WINDOW_SCRIPT, {
      keys: [keyA],
      arguments: ['60000', '1', randomUUID()],
    });

    const blockedA = (await redisClient.eval(SLIDING_WINDOW_SCRIPT, {
      keys: [keyA],
      arguments: ['60000', '1', randomUUID()],
    })) as number[];
    expect(blockedA[0]).toBe(0);

    const allowedB = (await redisClient.eval(SLIDING_WINDOW_SCRIPT, {
      keys: [keyB],
      arguments: ['60000', '1', randomUUID()],
    })) as number[];
    expect(allowedB[0]).toBe(1);
  });

  it('should return a Redis error reply for invalid arguments', async () => {
    const key = `${KEY_PREFIX}${randomUUID()}`;

    await expect(
      redisClient.eval(SLIDING_WINDOW_SCRIPT, {
        keys: [key],
        arguments: ['0', '5', randomUUID()],
      })
    ).rejects.toThrow(/Invalid arguments/);
  });
});
