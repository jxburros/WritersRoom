// Makes manuscript.md from chapters/, and says which scenes the Writers Room project has otherwise.
// From the main folder, after `npm run build`:  node books/what-did-you-do-yesterday/sync.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const files = fs.readdirSync(path.join(here, 'chapters')).filter((name) => name.endsWith('.md')).sort();
const chapters = files.map((name) => fs.readFileSync(path.join(here, 'chapters', name), 'utf8').trim());
fs.writeFileSync(path.join(here, 'manuscript.md'), `# What Did You Do Yesterday\n\n*Act one: Good Morning*\n\n${chapters.join('\n\n')}\n`);
console.log(`manuscript.md: ${chapters.length} chapters, ${chapters.join(' ').split(/\s+/).length} words.`);

const room = path.join(here, 'writers-room');
const api = path.join(here, '../../dist/api/index.js');
if (fs.existsSync(room) && fs.existsSync(api)) {
  const { openRoom } = await import(api);
  const project = openRoom(room);
  const reader = { id: 'sync', name: 'Sync', kind: 'system', roles: ['reviewer'] };
  const plain = (text) => text.split(/\n{2,}/).map((one) => one.trim()).filter(Boolean).join('\n\n');
  const off = [];
  chapters.forEach((chapter, at) => chapter.replace(/^## .*\n/, '').split(/\n\*\*\*\n/).forEach((text, index) => {
    const scene = `c${at + 1}s${index + 1}`;
    let blocks = [];
    try { blocks = project.call(reader, 'read_scene', { scene }).blocks ?? []; } catch { /* not in the project yet */ }
    if (plain(blocks.map((block) => block.text).join('\n\n')) !== plain(text)) off.push(scene);
  }));
  console.log(off.length ? `The project has another text of: ${off.join(', ')}. Submit them there as drafts, so that their reviews are asked for again.` : 'The project has the same text.');
}
