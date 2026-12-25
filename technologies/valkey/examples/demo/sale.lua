#!lua name=sale

-- KEYS of all functions: the stock (a number), the reservations (a sorted set with the end of
-- each as score), the buyers (a set) and the orders (a stream). They share one hash tag, so the
-- functions also work in a cluster.

local function now() return tonumber(server.call('TIME')[1]) end

local function release(keys)
  local expired = server.call('ZRANGE', keys[2], '-inf', now(), 'BYSCORE', 'LIMIT', 0, 100)
  if #expired > 0 then
    server.call('ZREM', keys[2], unpack(expired))
    server.call('INCRBY', keys[1], #expired)
  end
  return #expired
end

-- ARGV: the customer and the lifetime in seconds. Each customer gets one piece.
local function reserve(keys, args)
  local customer = args[1]
  if server.call('SISMEMBER', keys[3], customer) == 1 then return 'bought' end
  release(keys)
  if server.call('ZSCORE', keys[2], customer) then return 'reserved' end
  if tonumber(server.call('GET', keys[1]) or '0') < 1 then return 'sold-out' end
  server.call('DECR', keys[1])
  server.call('ZADD', keys[2], now() + tonumber(args[2]), customer)
  return 'reserved'
end

-- ARGV: the customer. The reservation ends and the order begins in the same step.
local function buy(keys, args)
  local customer = args[1]
  if server.call('SISMEMBER', keys[3], customer) == 1 then return 'bought' end
  local ends = tonumber(server.call('ZSCORE', keys[2], customer) or '0')
  if ends <= now() then return 'expired' end
  server.call('ZREM', keys[2], customer)
  server.call('SADD', keys[3], customer)
  server.call('XADD', keys[4], '*', 'customer', customer)
  return 'bought'
end

server.register_function('sale_reserve', reserve)
server.register_function('sale_buy', buy)
server.register_function('sale_release', release)
