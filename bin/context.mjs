// Pi reads its model catalog once at startup. Select a prepared local directory
// for the running BXD window, without editing the shared models.json or session.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const base = process.env.PI_CODING_AGENT_DIR;
if (base && !process.argv.includes('--agent-dir')) {
  try {
    const reply = await fetch('http://127.0.0.1:8080/health', {
      redirect: 'error', signal: AbortSignal.timeout(700), headers: {Connection: 'close'}
    });
    if (reply.ok) {
      const info = await reply.json();
      if (info.status === 'ok' && info.model === 'muse-glimmer-uncensored' &&
          [120000, 130000, 200000, 224000, 260000].includes(info.max_context)) {
        const dir = join(base, 'contexts', String(info.max_context));
        if (existsSync(join(dir, 'models.json'))) process.env.PI_CODING_AGENT_DIR = dir;
      }
    }
  } catch {
    // The local server may be stopped or still loading during BB model discovery.
    // Keep the normal offline catalog; never fall back to a cloud model.
  }
}
