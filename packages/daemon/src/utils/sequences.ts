export interface SeqCounter {
  next(): number;
  peek(): number;
}

export function createSeqCounter(start = 0): SeqCounter {
  let value = start;
  return {
    next: () => ++value,
    peek: () => value,
  };
}
