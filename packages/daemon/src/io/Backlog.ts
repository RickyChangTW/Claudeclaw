export interface BacklogEntry {
  seq: number;
  ts: number;
  channel: 'stdout' | 'stderr';
  data: Buffer;
}

export class Backlog {
  private entries: BacklogEntry[] = [];
  private bytes = 0;

  constructor(private readonly maxBytes: number) {}

  append(entry: BacklogEntry): void {
    this.entries.push(entry);
    this.bytes += entry.data.byteLength;
    while (this.bytes > this.maxBytes && this.entries.length > 0) {
      const dropped = this.entries.shift();
      if (dropped) this.bytes -= dropped.data.byteLength;
    }
  }

  since(seq: number): BacklogEntry[] {
    return this.entries.filter((e) => e.seq > seq);
  }

  size(): number {
    return this.entries.length;
  }
}
