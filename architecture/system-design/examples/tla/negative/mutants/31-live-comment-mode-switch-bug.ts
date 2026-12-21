// Seeded-bug mutant of LiveCommentModeSwitch: sampling exits at samplingEnter instead of samplingExit.
export type DeliveryMode = 'push' | 'sampling' | 'snapshot';

export class LiveCommentModeSwitchBug {
  #mode: DeliveryMode = 'push';
  readonly samplingEnter: number;
  readonly samplingExit: number;
  readonly snapshotEnter: number;
  readonly snapshotExit: number;

  constructor(samplingEnter = 500, samplingExit = 250, snapshotEnter = 5000, snapshotExit = 2500) {
    this.samplingEnter = samplingEnter;
    this.samplingExit = samplingExit;
    this.snapshotEnter = snapshotEnter;
    this.snapshotExit = snapshotExit;
  }

  mode(): DeliveryMode {
    return this.#mode;
  }

  update(commentsPerSec: number): DeliveryMode {
    if (this.#mode === 'push' && commentsPerSec >= this.snapshotEnter) this.#mode = 'snapshot';
    else if (this.#mode === 'push' && commentsPerSec >= this.samplingEnter) this.#mode = 'sampling';
    else if (this.#mode === 'sampling' && commentsPerSec >= this.snapshotEnter)
      this.#mode = 'snapshot';
    else if (this.#mode === 'sampling' && commentsPerSec < this.samplingEnter) this.#mode = 'push';
    else if (this.#mode === 'snapshot' && commentsPerSec < this.samplingExit) this.#mode = 'push';
    else if (this.#mode === 'snapshot' && commentsPerSec < this.snapshotExit)
      this.#mode = 'sampling';
    return this.#mode;
  }
}
