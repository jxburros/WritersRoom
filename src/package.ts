import fs from 'node:fs';
import path from 'node:path';
import { JOURNAL_DIR } from './core/engine.js';
import { RoomError } from './core/util.js';

/**
 * The whole project as one JSON file, for moving it without loss: every id,
 * passage, decision, link and version comes back exactly, because the file holds
 * the journal itself. Clean prose is a different export and carries none of this.
 */

export interface Package { format: 'writers-room-package'; version: 1; exported_at: string; files: Array<{ name: string; text: string }> }

export function pack(dir: string): Package {
  const journal = path.join(dir, JOURNAL_DIR);
  if (!fs.existsSync(journal)) throw new RoomError('not_found', `There is no project in ${dir}.`);
  const files = fs.readdirSync(journal).filter((name) => name.endsWith('.jsonl')).sort().map((name) => ({ name, text: fs.readFileSync(path.join(journal, name), 'utf8') }));
  return { format: 'writers-room-package', version: 1, exported_at: new Date().toISOString(), files };
}

export function unpack(input: unknown, dir: string): number {
  const given = input as Package;
  if (given?.format !== 'writers-room-package' || !Array.isArray(given.files)) throw new RoomError('invalid', 'That is not a Writers Room package.');
  if (given.version !== 1) throw new RoomError('invalid', 'That package was made by a newer version of Writers Room.');
  const journal = path.join(dir, JOURNAL_DIR);
  if (fs.existsSync(journal) && fs.readdirSync(journal).some((name) => name.endsWith('.jsonl'))) throw new RoomError('conflict', `There is already a project in ${dir}. Unpack into an empty folder.`);
  fs.mkdirSync(journal, { recursive: true });
  for (const file of given.files) {
    if (typeof file?.name !== 'string' || !/^[a-z0-9]{4,16}-\d{4,}\.jsonl$/.test(file.name) || typeof file.text !== 'string') throw new RoomError('invalid', 'The package holds a file that is not a journal file.');
    fs.writeFileSync(path.join(journal, file.name), file.text);
  }
  return given.files.length;
}
