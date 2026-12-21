// Mutant: LogicalPartition ignores the 20 GB ceiling and accepts every write.
export const LOGICAL_PARTITION_LIMIT_BYTES = 20 * 1024 * 1024 * 1024;

export class LogicalPartitionBug {
  public bytesUsed = 0;

  write(sizeBytes: number): { status: number; substatus?: number; code?: string } {
    // Seeded bug: ignores the 20 GB logical partition ceiling and accepts every write.
    this.bytesUsed += sizeBytes;
    return { status: 201 };
  }
}
