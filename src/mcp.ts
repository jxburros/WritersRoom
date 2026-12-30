import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { openRoom } from './api/index.js';
import { bool, object, str, type Room } from './api/room.js';
import type { EngineOptions } from './core/engine.js';
import type { ActorRef } from './core/journal.js';
import { slug } from './core/schema.js';
import { RoomError } from './core/util.js';
import { craftView } from './core/craft/catalog.js';
import { GUIDE, INSTRUCTIONS, READER_INSTRUCTIONS } from './guide.js';

/**
 * Writers Room as a program that speaks the Model Context Protocol over its own
 * input and output: one JSON message per line. This is the form in which
 * Togetherness gives it to agents. It opens no connection of any kind.
 *
 * Who the caller is, and what it may do, comes from how the program was
 * started. Nothing a model sends can change that.
 */

export const VERSION = '0.1.0';
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
/** Togetherness cuts an answer at 40,000 characters. */
const MAX_ANSWER = 36_000;
/** No tool's listing may be longer than this. tests/mcp-surface.test.ts holds every tool, and the whole, to a baseline that may shrink and not grow. */
export const TOOL_CAP = 2000;

/**
 * The tools an agent sees: a few, by what the agent is doing, each with an
 * action that picks one operation and options that are its input. Every
 * operation is still there; its full input is paid for only when it is needed,
 * from the guide or in the error that a wrong field brings back. The JSON API
 * keeps one route per operation.
 */
export const GROUPS: Array<{ name: string; about: string; actions: string[] }> = [
  { name: 'project', about: 'The project and its plan: records, names, history, branches, import and export.', actions: ['get_project', 'put_records', 'get_records', 'get_history', 'check_names', 'branches', 'import_text', 'export', 'sign_in'] },
  { name: 'read', about: 'Read the story: scenes, passages and their connections, how things stand at a point, timeline, dialogue, voices, the whole book.', actions: ['read_scene', 'search', 'find_passages', 'inspect_passage', 'compare_revisions', 'get_coverage', 'get_state', 'get_reader_exposure', 'get_timeline', 'dialogue', 'extract_dialogue', 'get_narrator', 'get_voice', 'read_book'] },
  { name: 'draft', about: 'Write: take work on, get its context, submit drafts with their connections and continuity log, give work back.', actions: ['claim_work', 'get_context', 'submit_draft', 'add_links', 'log_continuity', 'release_work', 'list_work', 'report_usage'] },
  { name: 'review', about: 'Review others\' work: connections, signatures, the plan, the review board, findings, notes and reports.', actions: ['review_link', 'sign_review', 'second_look', 'review_board', 'review_queue', 'resolve_finding', 'file_report', 'discuss', 'alternatives', 'get_continuity'] },
  { name: 'check', about: 'Run the checks, and see points for interest and the shapes a story can take.', actions: ['validate', 'get_points', 'get_shapes'] },
  { name: 'change', about: 'Publish: put a change forward, approve it, make it.', actions: ['propose_change', 'approve', 'commit_change'] },
];
/** One line on each action, for the list of the tool it belongs to. */
export const SUMMARY: Record<string, string> = {
  get_project: "brief, rules, who you are, books, chapters and scenes in order, what is done",
  put_records: "make or change records of the plan, all or none",
  get_records: "records by id, type, kind or words",
  get_history: "every version of a record, and who changed what",
  check_names: "the ban list: whether names are free, banned phrases in a text",
  branches: "alternate versions of the story: make, compare, merge",
  import_text: "bring in a manuscript or a script",
  export: "the manuscript as clean Markdown, text or Fountain",
  sign_in: "the name your work is recorded under, once, first",
  read_scene: "a scene as paragraphs with ids, its frames and connections",
  search: "words in the published text",
  find_passages: "the passages connected to a record",
  inspect_passage: "everything that rests on a passage",
  compare_revisions: "two revisions side by side, and what became of connections",
  get_coverage: "where a record is planned, present, missing or stale",
  get_state: "how things stand for a record at a point, from a perspective",
  get_reader_exposure: "what a reader has met up to a point",
  get_timeline: "reading order and story order, subplots and tracked things",
  dialogue: "what a character has said, to whom",
  extract_dialogue: "only what is said, all or one character's",
  get_narrator: "who tells each scene, whose view, what they may know",
  get_voice: "how the narration and each speaker sound; blind listening",
  read_book: "the whole book for one reader, with the questions to answer",
  claim_work: "reserve scenes and record what the work rests on",
  get_context: "what to know before writing a scene, within a budget",
  submit_draft: "save a draft with its connections and continuity log; get every check",
  add_links: "connect passages to the plan",
  log_continuity: "what a text sets, changes and relies on",
  release_work: "give an assignment back, with a note",
  list_work: "assignments, and which need another look",
  report_usage: "tokens and cost spent",
  review_link: "accept or reject connections as evidence",
  sign_review: "sign that a scene's cast, continuity, voice or reading is checked",
  second_look: "read and agree to plan records another agent made",
  review_board: "what must be read again, in blocks: claim, read, sign",
  review_queue: "what waits for review: links, findings, notes, chapters not done",
  resolve_finding: "decide on a finding: waive, or note why it stands",
  file_report: "a note, a verdict, a reader's report, an audition, an editorial judgement",
  discuss: "a comment on a record or passage",
  alternatives: "gather answers to a plot question blind, side by side",
  get_continuity: "how things stand on entry to a scene, and its log",
  validate: "run the checks: findings with their evidence",
  get_points: "points for interest: what scenes bring and should reach",
  get_shapes: "the shapes, paths and genres a story can follow",
  propose_change: "put a change forward and see what it would do",
  approve: "a reviewer's verdict on a change",
  commit_change: "make a change, all or nothing",
};
export interface Surface { tools: Record<string, number>; total_chars: number; total_tokens: number; instructions_chars: number }

/** What the tools cost an agent with every call, measured as they are listed: for a full agent and for a reader. */
export function surface(): Record<'agent' | 'reader', Surface> {
  const measure = (roles: ActorRef['roles']): Surface => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wr-surface-'));
    try {
      const server = new McpServer(dir, { actor: { id: 'agent-measure', name: 'Measure', kind: 'agent', roles }, named: true });
      const tools = server.tools();
      const total = JSON.stringify(tools).length;
      const instructions = roles.every((role) => role === 'reader') ? READER_INSTRUCTIONS : INSTRUCTIONS;
      return { tools: Object.fromEntries(tools.map((tool) => [String(tool.name), JSON.stringify(tool).length])), total_chars: total, total_tokens: Math.round(total / 4), instructions_chars: instructions.length };
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  };
  return { agent: measure(['coordinator', 'planner', 'writer', 'reviewer']), reader: measure(['reader']) };
}

/** Every way the tools are larger than the baseline, and every tool over the cap. */
export function surfaceGrowth(now: Record<string, Surface>, baseline: Record<string, Surface | undefined>): string[] {
  const out: string[] = [];
  for (const [who, mine] of Object.entries(now)) {
    const was = baseline[who];
    if (!was) { out.push(`${who}: no baseline`); continue; }
    for (const key of ['total_chars', 'instructions_chars'] as const) if (mine[key] > was[key]) out.push(`${who} ${key}: ${was[key]} -> ${mine[key]}`);
    for (const [tool, size] of Object.entries(mine.tools)) {
      if (size > (was.tools[tool] ?? 0)) out.push(`${who} ${tool}: ${was.tools[tool] ?? 'new'} -> ${size}`);
      if (size > TOOL_CAP) out.push(`${who} ${tool}: ${size} is over the cap of ${TOOL_CAP}`);
    }
  }
  return out;
}

/** The tool each action is reached by. */
export const ACTION_TOOL: Record<string, string> = Object.fromEntries(GROUPS.flatMap((group) => group.actions.map((action) => [action, group.name])));
const firstSentence = (text: string): string => { const one = text.split(/(?<=[.!?])\s/)[0] ?? text; return one.length > 90 ? `${one.slice(0, 87).replace(/\s+\S*$/, '')}…` : one; };

export interface McpOptions extends EngineOptions {
  actor: ActorRef;
  /** The name was given by whoever started the program, so a caller cannot set one. */
  named: boolean;
}

export class McpServer {
  readonly room: Room;
  private actor: ActorRef;
  private signedIn: boolean;

  constructor(dir: string, options: McpOptions) {
    this.actor = options.actor;
    this.signedIn = options.named;
    this.room = openRoom(dir, options);
    if (!options.named) this.actor = { ...this.actor, id: `agent-${this.room.engine.journal.writer}`, name: `Agent ${this.room.engine.journal.writer.slice(0, 4)}` };
    this.room.add(
      {
        name: 'guide',
        description: `How Writers Room works, by topic, and what each action takes. A topic: ${Object.keys(GUIDE).join(', ')}. An action's name (such as submit_draft): what it does and its options in full. Nothing: the instructions and every action by tool.`,
        input: object({ topic: str('A topic or an action.') }),
        reader: true,
        run: (ctx, input) => {
          const topic = typeof input.topic === 'string' ? input.topic : '';
          if (this.readerOnly) return { text: READER_INSTRUCTIONS };
          // What is on in this project goes with the catalogue.
          if (topic === 'craft') return { topic, text: GUIDE[topic], here: craftView(ctx.model) };
          // An action: what it does and everything it takes, in full.
          const operation = this.room.ops.get(topic);
          if (operation && ACTION_TOOL[topic]) return { action: topic, tool: ACTION_TOOL[topic], description: operation.description, options: operation.input };
          return GUIDE[topic] ? { topic, text: GUIDE[topic] } : { topics: Object.keys(GUIDE), actions: ACTION_TOOL, text: INSTRUCTIONS };
        },
      },
      {
        name: 'sign_in',
        description: 'Sets the name your work is recorded under, once and before anything else is done. Work recorded under the same name in an earlier session is yours again. What you may do does not change.',
        input: object({ name: str('Your name.'), keep: bool('Leave unset.') }, ['name']),
        reader: true,
        run: (_ctx, input) => {
          const name = String(input.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
          if (!name || !slug(name)) throw new RoomError('invalid', 'Give a name with at least one letter or digit.');
          if (this.signedIn && this.actor.name !== name) throw new RoomError('forbidden', `This session is ${this.actor.name}, and stays that.`);
          // Work already done here is on record under the session's first name. Taking another now would make it somebody else's.
          if (!this.signedIn && this.room.engine.journal.count > 0) throw new RoomError('forbidden', `This session has already done work as ${this.actor.name}, and stays that. A name is given before anything else.`);
          this.actor = { ...this.actor, id: `agent-${slug(name)}`, name };
          this.signedIn = true;
          return { ok: true, you: { id: this.actor.id, name: this.actor.name, roles: this.actor.roles } };
        },
      },
    );
  }

  private get readerOnly(): boolean { return this.actor.roles.every((role) => role === 'reader'); }

  /** What this caller may use: the operations a reader may call, or all of them. */
  private allowed(action: string): boolean { return this.room.ops.has(action) && (!this.readerOnly || this.room.ops.get(action)!.reader === true); }

  tools(): Array<Record<string, unknown>> {
    const guide = this.room.ops.get('guide')!;
    const grouped = GROUPS.map((group) => ({ ...group, actions: group.actions.filter((action) => this.allowed(action)) })).filter((group) => group.actions.length).map((group) => ({
      name: group.name,
      description: `${group.about} action picks one, options is its input (guide with the action's name gives it in full; a wrong field brings it back). ${group.actions.map((action) => `${action}: ${SUMMARY[action] ?? firstSentence(this.room.ops.get(action)!.description)}.`).join(' ')}`,
      inputSchema: object({ action: str('What to do.', { enum: group.actions }), options: { type: 'object', description: 'The action\'s input.', properties: {} } }, ['action']),
      annotations: { readOnlyHint: !group.actions.some((action) => this.room.ops.get(action)!.writes), openWorldHint: false },
    }));
    return [...grouped, { name: guide.name, description: guide.description, inputSchema: guide.input, annotations: { readOnlyHint: true, openWorldHint: false } }];
  }

  /** A tool and its arguments as the operation they call. */
  private resolve(name: string, args: Record<string, unknown>): { action: string; input: Record<string, unknown> } {
    if (name === 'guide') return { action: 'guide', input: args };
    const group = GROUPS.find((one) => one.name === name)!;
    const action = typeof args.action === 'string' ? args.action : '';
    if (!group.actions.includes(action) || !this.allowed(action)) throw new RoomError('invalid', `${name} has no action "${action.slice(0, 40)}". It has: ${group.actions.filter((one) => this.allowed(one)).join(', ')}.${ACTION_TOOL[action] ? ` ${action} is an action of ${ACTION_TOOL[action]}.` : ''}`);
    const { action: _action, options, ...rest } = args;
    const input = typeof options === 'object' && options !== null && !Array.isArray(options) ? options as Record<string, unknown> : {};
    // A field given beside options rather than in it is taken as meant.
    return { action, input: { ...rest, ...input } };
  }

  call(name: string, args: unknown): { content: Array<{ type: 'text'; text: string }>; isError: boolean } {
    try {
      // An answer has to fit. A long scene comes in parts unless the caller says how much it takes.
      const { action, input: given } = this.resolve(name, (typeof args === 'object' && args !== null ? args : {}) as Record<string, unknown>);
      let result: unknown;
      try {
        result = this.room.call(this.actor, action, action === 'read_scene' && given.max_chars === undefined ? { ...given, max_chars: given.links === true ? 9000 : 24_000 } : given);
      } catch (error) {
        // A call the action could not take comes back with everything the action takes.
        if (error instanceof RoomError && error.code === 'invalid' && action !== 'guide' && (error.detail === undefined || typeof error.detail === 'object')) throw new RoomError('invalid', error.message, { ...(error.detail as object | undefined), action, options: this.room.ops.get(action)!.input });
        throw error;
      }
      let text = JSON.stringify(result);
      if (text.length > MAX_ANSWER) return { content: [{ type: 'text', text: JSON.stringify({ code: 'too_large', message: `The answer is ${text.length} characters, more than fits. Ask for less at a time: a smaller limit, fewer scenes, or one record.` }) }], isError: true };
      return { content: [{ type: 'text', text }], isError: false };
    } catch (error) {
      if (!(error instanceof RoomError)) {
        const message = error instanceof Error ? error.message : String(error);
        process.stderr.write(`[writers-room] ${error instanceof Error && error.stack ? error.stack : message}\n`);
        return { content: [{ type: 'text', text: JSON.stringify({ code: 'internal', message: `Writers Room failed on this call: ${message}` }) }], isError: true };
      }
      let text = JSON.stringify({ code: error.code, message: error.message, ...(error.detail === undefined ? {} : { detail: error.detail }) });
      if (text.length > MAX_ANSWER) text = JSON.stringify({ code: error.code, message: error.message });
      return { content: [{ type: 'text', text }], isError: true };
    }
  }

  /** Answer one message. Returns nothing for a notification. */
  handle(message: any): Record<string, unknown> | null {
    if (typeof message !== 'object' || message === null || typeof message.method !== 'string') return null;
    const { id, method, params } = message;
    if (id === undefined) return null;
    const result = (value: unknown) => ({ jsonrpc: '2.0', id, result: value });
    switch (method) {
      case 'initialize': {
        const wanted = typeof params?.protocolVersion === 'string' ? params.protocolVersion : PROTOCOLS[0]!;
        return result({ protocolVersion: PROTOCOLS.includes(wanted) ? wanted : PROTOCOLS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'Writers Room', version: VERSION }, instructions: this.readerOnly ? READER_INSTRUCTIONS : INSTRUCTIONS });
      }
      case 'ping': return result({});
      case 'tools/list': return result({ tools: this.tools() });
      case 'tools/call': {
        if (typeof params?.name !== 'string' || !(params.name === 'guide' || GROUPS.some((group) => group.name === params.name))) return { jsonrpc: '2.0', id, error: { code: -32602, message: `There is no tool called ${String(params?.name).slice(0, 80)}.${ACTION_TOOL[params?.name] ? ` ${params.name} is an action of ${ACTION_TOOL[params.name]}.` : ''}` } };
        return result(this.call(params.name, params.arguments));
      }
      case 'resources/list': return result({ resources: [] });
      case 'prompts/list': return result({ prompts: [] });
      default: return { jsonrpc: '2.0', id, error: { code: -32601, message: `Writers Room has no method ${method}.` } };
    }
  }

  /** Read messages from input and write the answers to output until input ends. */
  listen(input: NodeJS.ReadableStream = process.stdin, output: NodeJS.WritableStream = process.stdout): Promise<void> {
    const lines = readline.createInterface({ input, crlfDelay: Infinity });
    lines.on('line', (line) => {
      if (!line.trim()) return;
      let message: unknown;
      try { message = JSON.parse(line); } catch { output.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'That is not JSON.' } })}\n`); return; }
      const answer = this.handle(message);
      if (answer) output.write(`${JSON.stringify(answer)}\n`);
    });
    return new Promise((resolve) => lines.once('close', resolve));
  }
}
