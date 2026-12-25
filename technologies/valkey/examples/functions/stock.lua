#!lua name=stock

-- KEYS: the stock (a number) and the reservations (a sorted set with the end of each as score).
-- ARGV: the reservation ID, the amount and the lifetime in seconds.
-- Returns the stock that is left, or -1 if there is not enough.
local function reserve(keys, args)
  local id, amount, seconds = args[1], tonumber(args[2]), tonumber(args[3])
  if not amount or amount < 1 or amount % 1 ~= 0 or not seconds then
    return server.error_reply('ERR amount and lifetime must be positive whole numbers')
  end
  local left = tonumber(server.call('GET', keys[1]) or '0')
  local member = amount .. ':' .. id
  -- A repeated call with the same ID takes nothing again.
  if server.call('ZSCORE', keys[2], member) then return left end
  if left < amount then return -1 end
  local now = tonumber(server.call('TIME')[1])
  server.call('ZADD', keys[2], now + seconds, member)
  return server.call('DECRBY', keys[1], amount)
end

-- KEYS: as above. Gives back what expired reservations hold, at most 100 per call.
local function release_expired(keys)
  local now = server.call('TIME')[1]
  local expired = server.call('ZRANGE', keys[2], '-inf', now, 'BYSCORE', 'LIMIT', 0, 100)
  local sum = 0
  for _, member in ipairs(expired) do
    sum = sum + tonumber(string.match(member, '^%d+'))
    server.call('ZREM', keys[2], member)
  end
  if sum > 0 then server.call('INCRBY', keys[1], sum) end
  return sum
end

server.register_function('stock_reserve', reserve)
server.register_function('stock_release_expired', release_expired)
server.register_function{
  function_name = 'stock_left',
  callback = function(keys) return tonumber(server.call('GET', keys[1]) or '0') end,
  flags = { 'no-writes' },
}
