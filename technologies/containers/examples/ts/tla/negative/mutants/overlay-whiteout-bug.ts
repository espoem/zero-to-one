// Faithful copy of OverlayFsResolver and OverlayFileEntry from technologies/containers/examples/ts/lib/containers-model.ts
// with one seeded bug: deleteFile returns without writing the whiteout marker to upperdir.
function utf8Encode(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < text.length) {
      const lo = text.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
        i++;
      }
    }
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

function utf8ByteLength(text: string): number {
  return utf8Encode(text).length;
}

export interface OverlayFileEntry {
  path: string;
  content: string;
  sizeBytes: number;
  isWhiteout?: boolean;
}

export class OverlayFsResolver {
  public readonly lowerdirs: Map<string, OverlayFileEntry>[];
  public readonly upperdir: Map<string, OverlayFileEntry>;
  public readonly workdir: Map<string, OverlayFileEntry>;

  constructor(
    lowerdirs: Map<string, OverlayFileEntry>[],
    upperdir: Map<string, OverlayFileEntry>,
    workdir: Map<string, OverlayFileEntry> = new Map(),
  ) {
    this.lowerdirs = lowerdirs;
    this.upperdir = upperdir;
    this.workdir = workdir;
  }

  public getMergedFile(path: string): OverlayFileEntry | null {
    // Upperdir takes precedence
    const upper = this.upperdir.get(path);
    if (upper) {
      if (upper.isWhiteout) {
        return null; // Deleted in upperdir via whiteout
      }
      return upper;
    }

    // Fall through lowers in order
    for (const lower of this.lowerdirs) {
      const entry = lower.get(path);
      if (entry) {
        if (entry.isWhiteout) {
          return null;
        }
        return entry;
      }
    }

    return null;
  }

  public modifyFile(
    path: string,
    newContent: string,
  ): { copyUpTriggered: boolean; copiedBytes: number } {
    const existingInUpper = this.upperdir.get(path);
    if (existingInUpper) {
      existingInUpper.content = newContent;
      existingInUpper.sizeBytes = utf8ByteLength(newContent);
      return { copyUpTriggered: false, copiedBytes: 0 };
    }

    // File only in lower? Triggers full copy-up!
    for (const lower of this.lowerdirs) {
      const lowerFile = lower.get(path);
      if (lowerFile && !lowerFile.isWhiteout) {
        // Copy-up amplification: the entire lower file must be copied to upper before modification!
        const copiedBytes = lowerFile.sizeBytes;
        this.upperdir.set(path, {
          path,
          content: newContent,
          sizeBytes: utf8ByteLength(newContent),
        });
        return { copyUpTriggered: true, copiedBytes };
      }
    }

    // Creating new file in upper
    this.upperdir.set(path, {
      path,
      content: newContent,
      sizeBytes: utf8ByteLength(newContent),
    });
    return { copyUpTriggered: false, copiedBytes: 0 };
  }

  public deleteFile(path: string): { whiteoutCreated: boolean; lowerShrunk: boolean } {
    let existsInLower = false;
    for (const lower of this.lowerdirs) {
      if (lower.has(path) && !lower.get(path)?.isWhiteout) {
        existsInLower = true;
        break;
      }
    }

    if (this.upperdir.has(path)) {
      this.upperdir.delete(path);
    }

    if (existsInLower) {
      // Seeded bug: whiteout marker is never written to upperdir.
      return { whiteoutCreated: true, lowerShrunk: false };
    }

    return { whiteoutCreated: false, lowerShrunk: false };
  }
}
