package dsa

/** Kadane's algorithm: maximum sum over all non-empty contiguous subarrays. */
def maxSubArray(nums: IndexedSeq[Int]): Int = {
  require(nums.nonEmpty, "maxSubArray requires at least one element")
  var currentSum = nums(0)
  var maxSum = nums(0)
  var i = 1
  while (i < nums.length) {
    currentSum = math.max(nums(i), currentSum + nums(i))
    maxSum = math.max(maxSum, currentSum)
    i += 1
  }
  maxSum
}
