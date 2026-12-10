export const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]

local windowMs = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local requestId = ARGV[3]

if not windowMs or not limit or not requestId or windowMs <= 0 then
    return redis.error_reply("Invalid arguments: windowMs, limit, and requestId are required")
end

-- Use Redis server time so multiple application servers use the same clock.
local redisTime = redis.call("TIME")
local nowMs = (tonumber(redisTime[1]) * 1000) + math.floor(tonumber(redisTime[2]) / 1000)
local windowStart = nowMs - windowMs

-- Step 1: Remove requests outside the rolling window.
redis.call("ZREMRANGEBYSCORE", key, "-inf", windowStart)

-- Step 2: Count requests still inside the window.
local requestCount = redis.call("ZCARD", key)

-- Step 3: Reject if the limit has already been reached.
if requestCount >= limit then
    local oldest = redis.call("ZRANGE", key, 0, 0, "WITHSCORES")
    local resetAt = (oldest[2] and (tonumber(oldest[2]) + windowMs)) or (nowMs + windowMs)
    local retryAfterMs = math.max(1, resetAt - nowMs)

    return {
        0,
        requestCount,
        resetAt,
        retryAfterMs
    }
end

-- Step 4: Add the new request.
redis.call("ZADD", key, nowMs, requestId)

-- Step 5: Set an expiration for automatic cleanup.
redis.call("PEXPIRE", key, windowMs)

-- Step 6: Calculate when the oldest active request expires.
local oldest = redis.call("ZRANGE", key, 0, 0, "WITHSCORES")
local resetAt = (oldest[2] and (tonumber(oldest[2]) + windowMs)) or (nowMs + windowMs)

return {
    1,
    requestCount + 1,
    resetAt,
    0
}
`;
