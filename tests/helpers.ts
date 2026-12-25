import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ActorRef, Role } from '../src/core/journal.js';

const made: string[] = [];

export function tempDir(name = 'wr'): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`)));
  made.push(dir);
  return dir;
}

export function cleanUp(): void {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
}

export const actor = (name: string, roles: Role[] = ['author'], kind: ActorRef['kind'] = roles.includes('author') ? 'human' : 'agent', more: Partial<ActorRef> = {}): ActorRef => ({ id: name.toLowerCase(), name, kind, roles, ...more });

/** What Togetherness does between calls: every copy gets the files of the others, and nobody's own files are touched. */
export function share(...dirs: string[]): void {
  for (const from of dirs) {
    for (const to of dirs) {
      if (from === to) continue;
      const source = path.join(from, 'journal');
      if (!fs.existsSync(source)) continue;
      fs.mkdirSync(path.join(to, 'journal'), { recursive: true });
      for (const name of fs.readdirSync(source)) {
        if (!name.endsWith('.jsonl')) continue;
        const text = fs.readFileSync(path.join(source, name));
        const target = path.join(to, 'journal', name);
        // A file only ever grows, and only its own writer adds to it. A shorter one is an older copy and never replaces a longer.
        if (!fs.existsSync(target) || fs.statSync(target).size < text.length) fs.writeFileSync(target, text);
      }
    }
  }
}
