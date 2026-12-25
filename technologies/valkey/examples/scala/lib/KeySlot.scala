package valkeytrack

import java.nio.charset.StandardCharsets.UTF_8

object KeySlot:
  val Slots = 16384

  /** CRC-16/XMODEM: polynomial 0x1021, start value 0. */
  def crc16(bytes: Array[Byte]): Int = bytes.foldLeft(0): (crc, byte) =>
    (1 to 8).foldLeft(crc ^ ((byte & 0xff) << 8)): (value, _) =>
      val shifted = value << 1
      (if (value & 0x8000) != 0 then shifted ^ 0x1021 else shifted) & 0xffff

  /** The part of the key that decides about the slot: the first `{…}` if it is
    * not empty.
    */
  def hashTag(key: String): String =
    val open = key.indexOf('{')
    val close = key.indexOf('}', open + 1)
    if open >= 0 && close > open + 1 then key.substring(open + 1, close)
    else key

  def keySlot(key: String): Int = crc16(hashTag(key).getBytes(UTF_8)) % Slots
