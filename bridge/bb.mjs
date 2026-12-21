// Keep this profile and its pinned ACP adapter isolated from global Pi.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { filterPrompt } from './instructions.mjs';

const root = resolve(import.meta.dirname, '..');
const env = { ...process.env,
  PI_CODING_AGENT_DIR: resolve(root, 'agent'),
  PI_CODING_AGENT_SESSION_DIR: resolve(root, 'agent', 'sessions'),
  PI_ACP_PI_COMMAND: resolve(root, 'bin', 'pi-muse.cmd'),
  PI_ACP_THINK_HOLD_MS: '0', PI_OFFLINE: '1',
  MUSE_ACCESS: process.argv[2] === '--full' ? 'full' : 'workspace'
};
const child = spawn(process.execPath, [resolve(import.meta.dirname, 'node_modules/pi-acp/dist/index.js')], {
  stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true, env
});
child.once('exit', code => { process.exitCode = code ?? 1; process.stdin.destroy(); });
process.stdin.setEncoding('utf8');
try {
  await pipeline(process.stdin, async function* (input) {
    let pending = '';
    for await (const chunk of input) {
      const frames = (pending + chunk).split('\n');
      pending = frames.pop();
      for (const frame of frames) if (frame.trim()) yield filterPrompt(frame, process.env.MUSE_COMPACT_BB === '1') + '\n';
    }
    if (pending.trim()) yield filterPrompt(pending, process.env.MUSE_COMPACT_BB === '1') + '\n';
  }, child.stdin);
} catch (error) {
  if (child.exitCode === null && !child.killed) {
    console.error('Pi ACP transport error:', error.code ?? error.name);
    child.stdin.end();
    process.exitCode = 1;
  }
}
