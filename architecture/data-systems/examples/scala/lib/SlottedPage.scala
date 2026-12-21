package datasys

import java.nio.ByteBuffer
import java.nio.ByteOrder
import scala.collection.mutable.ArrayBuffer

/** Fixed 8KB slotted page with a 16-byte header, 4-byte slot pointers, and a tuple heap that grows
  * downward.
  */
final class SlottedPage private (val buffer: Array[Byte], initialize: Boolean):
  import SlottedPage.*

  private val view: ByteBuffer = ByteBuffer.wrap(buffer).order(ByteOrder.LITTLE_ENDIAN)

  if initialize then
    pageLsn = 0L
    lowerOffset = HeaderSize
    upperOffset = PageSize
    itemCount = 0

  def pageLsn: Long = view.getLong(0)

  def pageLsn_=(value: Long): Unit = view.putLong(0, value)

  def lowerOffset: Int = view.getShort(8).toInt & 0xffff

  def lowerOffset_=(value: Int): Unit = view.putShort(8, value.toShort)

  def upperOffset: Int = view.getShort(10).toInt & 0xffff

  def upperOffset_=(value: Int): Unit = view.putShort(10, value.toShort)

  def itemCount: Int = view.getShort(12).toInt & 0xffff

  def itemCount_=(value: Int): Unit = view.putShort(12, value.toShort)

  def freeSpace: Int = upperOffset - lowerOffset

  def insert(data: Array[Byte]): Option[Int] =
    val needed = ItemPointerSize + data.length
    if freeSpace < needed then None
    else
      val newUpper = upperOffset - data.length
      System.arraycopy(data, 0, buffer, newUpper, data.length)

      val slotIndex = itemCount
      val pointerOffset = HeaderSize + slotIndex * ItemPointerSize
      view.putShort(pointerOffset, newUpper.toShort)
      view.putShort(pointerOffset + 2, data.length.toShort)

      upperOffset = newUpper
      lowerOffset = pointerOffset + ItemPointerSize
      itemCount = slotIndex + 1
      Some(slotIndex)

  def get(slotIndex: Int): Option[Array[Byte]] =
    if slotIndex < 0 || slotIndex >= itemCount then None
    else
      val pointerOffset = HeaderSize + slotIndex * ItemPointerSize
      val offset = view.getShort(pointerOffset).toInt & 0xffff
      val length = view.getShort(pointerOffset + 2).toInt & 0xffff
      if offset == 0 && length == 0 then None
      else Some(java.util.Arrays.copyOfRange(buffer, offset, offset + length))

  def delete(slotIndex: Int): Boolean =
    if slotIndex < 0 || slotIndex >= itemCount then false
    else
      val pointerOffset = HeaderSize + slotIndex * ItemPointerSize
      val offset = view.getShort(pointerOffset).toInt & 0xffff
      val length = view.getShort(pointerOffset + 2).toInt & 0xffff
      if offset == 0 && length == 0 then false
      else
        view.putShort(pointerOffset, 0)
        view.putShort(pointerOffset + 2, 0)
        true

  def compact(): Unit =
    val active = ArrayBuffer.empty[(Int, Array[Byte])]
    var i = 0
    while i < itemCount do
      get(i).foreach(data => active += ((i, data)))
      i += 1

    var currentUpper = PageSize
    active.foreach { case (slotIndex, data) =>
      currentUpper -= data.length
      System.arraycopy(data, 0, buffer, currentUpper, data.length)
      val pointerOffset = HeaderSize + slotIndex * ItemPointerSize
      view.putShort(pointerOffset, currentUpper.toShort)
      view.putShort(pointerOffset + 2, data.length.toShort)
    }
    upperOffset = currentUpper

object SlottedPage:
  val PageSize: Int = 8192
  val HeaderSize: Int = 16
  val ItemPointerSize: Int = 4

  def empty(): SlottedPage = new SlottedPage(new Array[Byte](PageSize), initialize = true)

  def fromBuffer(buffer: Array[Byte]): SlottedPage =
    if buffer.length != PageSize then
      throw new IllegalArgumentException("Buffer must be 8192 bytes")
    new SlottedPage(buffer, initialize = false)

  def apply(): SlottedPage = empty()

  def apply(buffer: Array[Byte]): SlottedPage = fromBuffer(buffer)
