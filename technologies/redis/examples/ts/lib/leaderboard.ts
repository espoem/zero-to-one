// Module 07: one sorted-set score that holds the points and the time they were reached.
// A score is a double, which is exact for whole numbers up to 2^53. The upper part of the
// number holds the points; the lower 23 bits hold the time that is left in the season.

const TIME_BITS = 23; // 8 388 608 seconds are about 97 days
const TIME_RANGE = 2 ** TIME_BITS;
export const MAX_POINTS = 2 ** (53 - TIME_BITS) - 1;

/** More points win. With equal points, the player who reached them earlier wins. */
export function encodeScore(points: number, secondsIntoSeason: number): number {
  if (!Number.isInteger(points) || points < 0 || points > MAX_POINTS)
    throw new RangeError(`points must be a whole number from 0 to ${MAX_POINTS}`);
  if (
    !Number.isInteger(secondsIntoSeason) ||
    secondsIntoSeason < 0 ||
    secondsIntoSeason >= TIME_RANGE
  )
    throw new RangeError(`the season must be shorter than ${TIME_RANGE} seconds`);
  return points * TIME_RANGE + (TIME_RANGE - 1 - secondsIntoSeason);
}

export function decodeScore(score: number): { points: number; secondsIntoSeason: number } {
  return {
    points: Math.floor(score / TIME_RANGE),
    secondsIntoSeason: TIME_RANGE - 1 - (score % TIME_RANGE),
  };
}
