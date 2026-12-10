
import { redisClient } from "../config/redis.js";

const fixedWindowScript = `
    local count = redis.call("INCR", KEYS[1])

    if count == 1 then
        redis.call("PEXPIRE", KEYS[1], ARGV[1])
    end

    local ttl = redis.call("PTTL", KEYS[1])

    return { count, ttl }
`;

export async function testFixedWindow(
    clientId: string
) {
    const key = `rate-limit:fixed:${clientId}`;

    const result = await redisClient.eval(
        fixedWindowScript,
        {
            keys: [key],
            arguments: ["60000"]
        }
    );

    console.log("Fixed window result:", result);
}
