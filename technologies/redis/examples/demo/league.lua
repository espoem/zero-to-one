#!lua name=league

-- The same numbers as in examples/ts/lib/leaderboard.ts.
local TIME_RANGE = 8388608
local MAX_POINTS = 1073741823

-- A new player, or nothing if the name is taken. A guest gets an end in the same step: with two
-- commands, a crash in between would leave a guest forever.
-- KEYS: player. ARGV: profile as JSON, seconds until a guest is removed (0 = never)
redis.register_function('league_join', function(keys, args)
  if not redis.call('JSON.SET', keys[1], '$', args[1], 'NX') then return 0 end
  if tonumber(args[2]) > 0 then redis.call('EXPIRE', keys[1], args[2]) end
  return 1
end)

-- Counts one match once. Redis does not undo a script that fails in the middle, so every check
-- comes before the first write.
-- KEYS: result, player, board. ARGV: name, points, start of the season in seconds
redis.register_function('league_result', function(keys, args)
  local profile = redis.call('JSON.GET', keys[2], '$.points', '$.guest')
  if not profile then return 'unknown player' end
  profile = cjson.decode(profile)
  if profile['$.guest'][1] then return 'guests have no points' end
  local time = tonumber(redis.call('TIME')[1]) - tonumber(args[3])
  if time < 0 or time >= TIME_RANGE then return 'the season is over' end
  if profile['$.points'][1] + tonumber(args[2]) > MAX_POINTS then return 'too many points' end

  if not redis.call('SET', keys[1], '1', 'NX', 'EX', 86400) then return 'counted before' end
  local points = cjson.decode(redis.call('JSON.NUMINCRBY', keys[2], '$.points', args[2]))[1]
  local score = points * TIME_RANGE + TIME_RANGE - 1 - time
  redis.call('ZADD', keys[3], string.format('%.0f', score), args[1])
  return 'counted'
end)
