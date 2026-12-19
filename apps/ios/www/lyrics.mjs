export function parseSrt(input) {
  const stamp = (s) => {
    const m = /^(\d+):(\d{2}):(\d{2})[,.](\d{3})$/.exec(s);
    return m
      ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000
      : NaN;
  };
  return String(input || '')
    .replace(/\r/g, '')
    .replace(/^\uFEFF/, '')
    .split(/\n\s*\n/)
    .flatMap((block) => {
      const lines = block.split('\n');
      const i = lines.findIndex((line) => line.includes('-->'));
      if (i < 0) return [];
      const m = /^\s*(\S+)\s*-->\s*(\S+)/.exec(lines[i]);
      if (!m) return [];
      const start = stamp(m[1]),
        end = stamp(m[2]),
        text = lines
          .slice(i + 1)
          .join('\n')
          .trim();
      return Number.isFinite(start) && Number.isFinite(end) && end > start && text
        ? [{ start, end, text }]
        : [];
    })
    .sort((a, b) => a.start - b.start);
}
export function activeLine(cues, position) {
  return cues.find((c) => position >= c.start && position < c.end)?.text || '';
}
