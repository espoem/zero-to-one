package scalafp.lib

import java.util.concurrent.atomic.AtomicLong

final class CasCounter:
  private val value = AtomicLong(0L)

  def increment(): Long =
    var observed = value.get()
    while !value.compareAndSet(observed, observed + 1L) do observed = value.get()
    observed + 1L

  def get(): Long = value.get()
