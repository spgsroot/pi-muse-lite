// BB puts its preamble in a separate first block. Never scan ordinary user text.
const plugin = /^The following (?:dynamic )?instructions come from the BB plugin "([^"]+)":$/;
const optional = new Set(['bb-guide', 'browser-automation', 'workflows']);
const boundary = line => /^The following .*instructions come from /.test(line) ||
  line.startsWith('bb skills are reusable instruction folders.');

export function filterPrompt(line, lite) {
  if (!lite) return line;
  const request = JSON.parse(line);
  if (request.method !== 'session/prompt') return line;
  const blocks = request.params?.prompt;
  if (!Array.isArray(blocks) || blocks.length < 2 || blocks[0]?.type !== 'text') return line;
  const header = blocks[0];
  const match = /^<system_instructions>\r?\n([\s\S]*)\r?\n<\/system_instructions>\s*$/.exec(header.text);
  if (!match) return line;
  const lines = match[1].split(/\r?\n/);
  const kept = [];
  for (let i = 0; i < lines.length;) {
    const text = lines[i++];
    if (optional.has(plugin.exec(text)?.[1])) {
      while (i < lines.length && !boundary(lines[i])) i++;
      continue;
    }
    if (text.startsWith('bb skills are reusable instruction folders.') &&
        lines[i] === '' && lines[i+1] === 'Available bb skills:') {
      i += 2;
      while (lines[i]?.startsWith('- ') && lines[i].includes(' (SKILL.md: ') && lines[i].endsWith(')')) i++;
      continue;
    }
    kept.push(text);
  }
  const result = kept.join('\n').trim();
  if (result) header.text = `<system_instructions>\n${result}\n</system_instructions>\n\n`;
  else blocks.shift();
  return JSON.stringify(request);
}
