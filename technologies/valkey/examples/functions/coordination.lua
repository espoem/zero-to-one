#!lua name=coordination

-- KEYS: the lock and the counter of its tokens. ARGV: the lifetime in milliseconds.
-- Returns the token, or 0 if somebody holds the lock.
local function lock(keys, args)
  if server.call('EXISTS', keys[1]) == 1 then return 0 end
  local token = server.call('INCR', keys[2])
  server.call('SET', keys[1], token, 'PX', args[1])
  return token
end

-- KEYS: the state of one caller. ARGV: milliseconds per request, and how many are allowed at once.
-- Returns 0 if the request is allowed, otherwise the milliseconds to wait.
local function gcra(keys, args)
  local interval, burst = tonumber(args[1]), tonumber(args[2])
  local time = server.call('TIME')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)
  local arrival = math.max(tonumber(server.call('GET', keys[1]) or '0'), now)
  local next_arrival = arrival + interval
  local allowed_at = next_arrival - interval * burst
  if now < allowed_at then return allowed_at - now end
  server.call('SET', keys[1], string.format('%.0f', next_arrival), 'PX', next_arrival - now)
  return 0
end

server.register_function('lock_acquire', lock)
server.register_function('gcra_request', gcra)
