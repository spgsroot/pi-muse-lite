// MIT, pi-loop-police-1.14.1/extensions/loop-police.ts. Pure excerpts. npm tarball SHA-256 b906cbb0016f2554b26af6e734e27dca75ffda1c783fb95729a5f2707e336cff
// Z-array: z[i] = length of the longest common prefix of s and s.slice(i).
function zArray(s: string): Int32Array {
  const n = s.length;
  const z = new Int32Array(n);
  if (n === 0) return z;
  z[0] = n;
  for (let i = 1, l = 0, r = 0; i < n; i++) {
    if (i < r) z[i] = Math.min(r - i, z[i - l]);
    while (i + z[i] < n && s.charCodeAt(z[i]) === s.charCodeAt(i + z[i])) z[i]++;
    if (i + z[i] > r) {
      l = i;
      r = i + z[i];
    }
  }
  return z;
}

// Character-level loop: the text ends in two adjacent identical copies of a
// block of minWindow..MAX_WINDOW chars. Computed as a Z-array over the
// reversed tail — z[w] >= w means the last w chars equal the w chars right
// before them — one O(tail) pass instead of the old O(MAX_WINDOW²) scan, and
// it still finds the smallest repeating block. Only the last 2×MAX_WINDOW
// chars are examined, so MAX_WINDOW caps the size of the repeating block.
// minWindow is THINKING_WINDOW for thinking, OUTPUT_WINDOW for output text.
export function detectRepeatingSuffix(
  text: string,
  minWindow: number,
  config: Record<string, number | string>
): { cleanPrefix: string } | null {
  const n = text.length;
  const maxW = Math.min(Number(config.MAX_WINDOW), Math.floor(n / 2));
  if (minWindow <= 0 || maxW < minWindow) return null;
  const tail = text.slice(Math.max(0, n - 2 * maxW));
  const z = zArray(tail.split("").reverse().join(""));
  for (let w = minWindow; w <= maxW; w++) {
    if (z[w] >= w) return { cleanPrefix: text.slice(0, n - w) };
  }
  return null;
}

function detectSequenceRepeat(history: string[]): number {
  const n = history.length;
  for (let w = 1; w <= Math.floor(n / 2); w++) {
    const tail = history.slice(n - w);
    const prev = history.slice(n - w * 2, n - w);
    if (prev.length === w && tail.every((v, i) => v === prev[i])) return w;
  }
  return 0;
}

function hashToolCall(toolName: string, input: unknown): string {
  return `${toolName}:${stableStringify(input)}`;
}

function stableStringify(val: unknown): string {
  if (val === null || typeof val !== "object") return JSON.stringify(val);
  if (Array.isArray(val)) return `[${val.map(stableStringify).join(",")}]`;
  const keys = Object.keys(val as object).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify((val as any)[k])}`).join(",")}}`;
}
export { detectSequenceRepeat, hashToolCall };
