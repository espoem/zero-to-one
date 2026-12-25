package kafkatrack

import java.util.zip.CRC32

private val MurmurM = 0x5bd1e995

def murmur2(data: Array[Byte]): Int =
  var hash = 0x9747b28c ^ data.length
  val blocks = data.length >> 2

  var block = 0
  while block < blocks do
    val start = block * 4
    var k = (data(start) & 0xff) |
      ((data(start + 1) & 0xff) << 8) |
      ((data(start + 2) & 0xff) << 16) |
      ((data(start + 3) & 0xff) << 24)
    k *= MurmurM
    k ^= k >>> 24
    k *= MurmurM
    hash = hash * MurmurM ^ k
    block += 1

  val tail = blocks * 4
  val remaining = data.length - tail
  if remaining == 3 then hash ^= (data(tail + 2) & 0xff) << 16
  if remaining >= 2 then hash ^= (data(tail + 1) & 0xff) << 8
  if remaining >= 1 then hash = (hash ^ (data(tail) & 0xff)) * MurmurM

  hash ^= hash >>> 13
  hash *= MurmurM
  hash ^ (hash >>> 15)

def murmur2Partition(key: Array[Byte], partitions: Int): Int =
  (murmur2(key) & 0x7fffffff) % partitions

def unsignedMurmur2Partition(key: Array[Byte], partitions: Int): Int =
  (java.lang.Integer.toUnsignedLong(murmur2(key)) % partitions).toInt

def crc32Partition(key: Array[Byte], partitions: Int): Int =
  val crc = CRC32()
  crc.update(key)
  (crc.getValue % partitions).toInt
