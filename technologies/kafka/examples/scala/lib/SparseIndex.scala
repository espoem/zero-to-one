package kafkatrack

final case class IndexEntry(offset: Int, position: Int)

def sparseIndexLookup(
    entries: Seq[IndexEntry],
    baseOffset: Int,
    target: Int
): IndexEntry =
  var low = 0
  var high = entries.size
  while low < high do
    val middle = (low + high) >>> 1
    if entries(middle).offset <= target then low = middle + 1
    else high = middle
  if low == 0 then IndexEntry(baseOffset, 0)
  else entries(low - 1)
