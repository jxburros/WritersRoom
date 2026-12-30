#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openRoom } from './api/index.js';
import { ROLES } from './core/access.js';
import { DEFAULT_PROJECT_DIR } from './core/engine.js';
import type { ActorRef, Clearance, Role } from './core/journal.js';
import { RoomError } from './core/util.js';
import { McpServer, VERSION } from './mcp.js';

const HELP = `Writers Room ${VERSION}

  writers-room serve [folder]      Open the review app on a folder, in the browser.
  writers-room mcp [folder]        Give the tools to an agent, over this program's input and output (MCP).
  writers-room tools               List the tools an agent gets, with what they cost against the baseline. --update locks a smaller surface in; --allow-growth accepts a larger one.
  writers-room demo [folder]       Put the example scene from the specification in a folder.
  writers-room import <file>       Bring a manuscript (Markdown, text) or a script (.fountain) into a folder.
  writers-room export              Print the manuscript as clean Markdown, or a script as Fountain (--format markdown|text|fountain).
  writers-room dialogue            Print only what is said. --speaker <id or name> for one character, --sure to leave out guesses.
  writers-room validate            Run the checks and print what is open.
  writers-room measure             Count what went into the project: checks, corrections, revisions, tokens, time.
  writers-room package <file>      Save the whole project, with its history, as one JSON file.
  writers-room unpack <file>       Make a project from such a file, in an empty folder.

Common options:
  --folder <path>     The working folder. Default: the current one.
  --dir <name>        The project's folder inside it. Default: ${DEFAULT_PROJECT_DIR}. "." for the working folder itself.
  --seal <key>        A key without which the project cannot be read or changed.
  --seal-file <path>  A file that holds the key.

For mcp:
  --role <roles>      What the agent may do, separated by commas: ${ROLES.join(', ')}. Default: writer,planner,reviewer.
  --actor <name>      The name its work is recorded under. Without it, the agent gives one with sign_in.
  --clearance <c>     full, limited (only what is not restricted or secret) or reader (only published prose).
  --through <scene>   The last scene it may read, such as s14 or s14#p3.

For serve:
  --port <n>          Default 47350.
  --no-open           Do not open the browser.
  --name <name>       Your name as author. Default: Author.
  --tokens <file>     Tokens for agents that call the API: a JSON list of { token, name, roles, clearance, through }.
`;

export interface Args { command: string; rest: string[]; flags: Map<string, string | true> }

export function parseArgs(argv: string[]): Args {
  const flags = new Map<string, string | true>();
  const rest: string[] = [];
  const takes = new Set(['folder', 'dir', 'seal', 'seal-file', 'role', 'actor', 'clearance', 'through', 'port', 'name', 'out', 'book', 'segment-kb', 'host', 'tokens', 'format', 'speaker', 'scene']);
  for (let at = 0; at < argv.length; at += 1) {
    const arg = argv[at]!;
    if (!arg.startsWith('--')) { rest.push(arg); continue; }
    const [name, inline] = arg.slice(2).split(/=(.*)/s) as [string, string | undefined];
    if (inline !== undefined) flags.set(name, inline);
    else if (takes.has(name) && at + 1 < argv.length) { flags.set(name, argv[at + 1]!); at += 1; } else flags.set(name, true);
  }
  return { command: rest.shift() ?? 'help', rest, flags };
}

const flag = (args: Args, name: string): string | undefined => { const value = args.flags.get(name); return typeof value === 'string' ? value : undefined; };

export function projectDir(args: Args, positional = 0): string {
  const folder = path.resolve(flag(args, 'folder') ?? args.rest[positional] ?? '.');
  const dir = flag(args, 'dir') ?? DEFAULT_PROJECT_DIR;
  if (path.isAbsolute(dir) || dir.split(/[\\/]/).includes('..')) throw new RoomError('invalid', '--dir names a folder inside the working folder.');
  return path.join(folder, dir);
}

export function engineOptions(args: Args): { seal?: string; segmentBytes?: number } {
  const file = flag(args, 'seal-file');
  const seal = flag(args, 'seal') ?? (file ? fs.readFileSync(file, 'utf8').trim() : undefined) ?? process.env.WRITERS_ROOM_SEAL;
  const kb = Number(flag(args, 'segment-kb'));
  return { ...(seal ? { seal } : {}), ...(kb > 0 ? { segmentBytes: Math.round(kb * 1024) } : {}) };
}

export function agentActor(args: Args): { actor: ActorRef; named: boolean } {
  const roles = (flag(args, 'role') ?? 'writer,planner,reviewer').split(',').map((role) => role.trim()).filter(Boolean) as Role[];
  for (const role of roles) if (!ROLES.includes(role)) throw new RoomError('invalid', `There is no role called ${role}. The roles: ${ROLES.join(', ')}.`);
  const clearance = flag(args, 'clearance') as Clearance | undefined;
  if (clearance && !['full', 'limited', 'reader'].includes(clearance)) throw new RoomError('invalid', 'The clearance is full, limited or reader.');
  const name = flag(args, 'actor');
  const through = flag(args, 'through');
  const id = name ? `agent-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agent'}` : 'agent';
  return { actor: { id, name: name ?? 'Agent', kind: 'agent', roles, ...(clearance ? { clearance } : {}), ...(through ? { through } : {}) }, named: Boolean(name) };
}

const author = (args: Args): ActorRef => ({ id: 'author', name: flag(args, 'name') ?? 'Author', kind: 'human', roles: ['author'] });

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.flags.has('version')) { console.log(VERSION); return; }
  switch (args.command) {
    case 'mcp': {
      const { actor, named } = agentActor(args);
      // Output is for the protocol alone. Anything else goes to the error stream.
      await new McpServer(projectDir(args), { ...engineOptions(args), actor, named }).listen();
      return;
    }
    case 'serve': {
      const { serve } = await import('./http.js');
      await serve(projectDir(args), { ...engineOptions(args), port: Number(flag(args, 'port')) || undefined, host: flag(args, 'host'), open: !args.flags.has('no-open'), author: author(args), tokens: flag(args, 'tokens') });
      return;
    }
    case 'tools': {
      // The tools are held to a baseline that may shrink and not grow: tests/mcp-surface.test.ts.
      const { surface, surfaceGrowth, TOOL_CAP } = await import('./mcp.js');
      const file = path.resolve(flag(args, 'baseline') ?? 'tests/mcp-surface-baseline.json');
      const now = surface();
      const baseline = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { roles: {} };
      for (const [who, mine] of Object.entries(now)) {
        console.log(`${who}: ${Object.keys(mine.tools).length} tools, ${mine.total_chars} characters (about ${mine.total_tokens} tokens) with every call; instructions ${mine.instructions_chars}.`);
        for (const [tool, size] of Object.entries(mine.tools)) console.log(`  ${tool.padEnd(10)} ${String(size).padStart(5)}   baseline ${baseline.roles?.[who]?.tools?.[tool] ?? '-'}`);
      }
      const grown = surfaceGrowth(now, baseline.roles ?? {});
      for (const one of grown) console.log(`GROWTH ${one}`);
      if (!args.flags.has('update')) { if (grown.length) process.exitCode = 1; return; }
      if (grown.length && !args.flags.has('allow-growth')) { console.error('The baseline is not raised without --allow-growth.'); process.exitCode = 1; return; }
      fs.writeFileSync(file, `${JSON.stringify({ per_tool_cap: TOOL_CAP, roles: now }, null, 2)}\n`);
      console.log(`Wrote ${file}.`);
      return;
    }
    case 'demo': {
      const { demo } = await import('./demo.js');
      const dir = projectDir(args);
      demo(openRoom(dir, engineOptions(args)), author(args));
      console.log(`The example scene is in ${dir}. Open it with: writers-room serve --folder ${path.dirname(dir)}`);
      return;
    }
    case 'import': {
      const file = args.rest[0];
      if (!file) throw new RoomError('invalid', 'Name the file to bring in.');
      const result = openRoom(projectDir(args, 1), engineOptions(args)).call(author(args), 'import_text', { text: fs.readFileSync(file, 'utf8'), title: path.basename(file).replace(/\.[^.]+$/, ''), ...(/\.(fountain|spmd)$/i.test(file) ? { format: 'fountain' } : {}) });
      console.log(`Brought in ${result.scenes.length} scenes in ${result.chapters} chapters.`);
      return;
    }
    case 'export': {
      const result = openRoom(projectDir(args), engineOptions(args)).call(author(args), 'export', { to_folder: true, ...(flag(args, 'format') ? { format: flag(args, 'format') } : {}), ...(flag(args, 'book') ? { book: flag(args, 'book') } : {}) });
      const out = flag(args, 'out');
      const file = path.join(path.dirname(projectDir(args)), result.file);
      if (result.skipped) console.error(`Left out, because they are prose and not script: ${result.skipped.join(', ')}.`);
      if (out) { fs.copyFileSync(file, out); console.log(`${result.words} words written to ${out}.`); } else process.stdout.write(fs.readFileSync(file, 'utf8'));
      return;
    }
    case 'dialogue': {
      const room = openRoom(projectDir(args), engineOptions(args));
      const named = flag(args, 'speaker');
      let speakers: string[] | undefined;
      if (named) {
        const people = room.call(author(args), 'get_records', { type: 'object', query: named, limit: 200 }).records.filter((one: { kind?: string }) => one.kind === 'person' || one.kind === 'group') as Array<{ id: string; name?: string }>;
        const exact = people.filter((one) => one.id === named || one.name?.toLowerCase() === named.toLowerCase());
        const fits = exact.length ? exact : people;
        if (fits.length !== 1) throw new RoomError('invalid', fits.length ? `${named} could be ${fits.map((one) => `${one.name} (${one.id})`).join(' or ')}. Give the id.` : `There is nobody called ${named} in the plan.`);
        speakers = [fits[0]!.id];
      }
      const result = room.call(author(args), 'extract_dialogue', { to_folder: true, sure: args.flags.has('sure'), ...(speakers ? { speakers } : {}), ...(flag(args, 'scene') ? { scenes: [flag(args, 'scene')] } : {}), ...(flag(args, 'book') ? { book: flag(args, 'book') } : {}) });
      const file = path.join(path.dirname(projectDir(args)), result.file);
      const out = flag(args, 'out');
      if (out) fs.copyFileSync(file, out); else process.stdout.write(fs.readFileSync(file, 'utf8'));
      console.error(`${result.total} lines, ${result.guessed} with a guessed speaker. ${result.unattributed} lines here have no known speaker.`);
      return;
    }
    case 'validate': {
      const room = openRoom(projectDir(args), engineOptions(args));
      const result = room.call(author(args), 'validate', { limit: 200 });
      for (const finding of result.findings) console.log(`${finding.outcome.toUpperCase().padEnd(8)} ${finding.rule}  ${finding.scene ?? '-'}${finding.item ? ` ${finding.item}` : ''}  ${finding.message}`);
      console.log(`\n${result.pass} pass, ${result.fail} fail, ${result.unknown} unknown; ${result.blocking} block approval. Snapshot ${result.snapshot}.`);
      process.exitCode = result.blocking ? 1 : 0;
      return;
    }
    case 'measure': {
      const { measure } = await import('./measure.js');
      console.log(JSON.stringify(measure(openRoom(projectDir(args), engineOptions(args))), null, 2));
      return;
    }
    case 'package': {
      const { pack } = await import('./package.js');
      const file = args.rest[0] ?? 'writers-room-package.json';
      const made = pack(projectDir(args, 1));
      fs.writeFileSync(file, JSON.stringify(made));
      console.log(`${made.files.length} journal files written to ${file}.`);
      return;
    }
    case 'unpack': {
      const { unpack } = await import('./package.js');
      const file = args.rest[0];
      if (!file) throw new RoomError('invalid', 'Name the package file.');
      const count = unpack(JSON.parse(fs.readFileSync(file, 'utf8')), projectDir(args, 1));
      console.log(`${count} journal files restored to ${projectDir(args, 1)}.`);
      return;
    }
    default:
      console.log(HELP);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  main().catch((error) => {
    console.error(error instanceof RoomError ? error.message : error);
    process.exitCode = 1;
  });
}
