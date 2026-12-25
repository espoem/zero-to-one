package org.example

/** The name of a release. The class is saved with the pipeline, so it has to be serializable. */
class Release implements Serializable {
  final String target
  final int number

  Release(String target, int number) {
    if (!(target in ['staging', 'production'])) throw new IllegalArgumentException("unknown environment: ${target}")
    this.target = target
    this.number = number
  }

  String label() { "${target}-${number}" }
}
