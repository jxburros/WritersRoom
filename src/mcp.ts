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
        description: 'How Writers Room works, by topic: work (the usual order of work on a scene), contracts (what a scene\'s contract can ask and how each item is checked), relations (the kinds of connection between a passage and the plan), rules (the checks and their outcomes), records (what the plan holds), points (tropes and techniques, what they are worth and what a scene should reach), script (writing a script).',
        input: object({ topic: str('The topic.', { enum: Object.keys(GUIDE) }) }),
        reader: true,
        run: (ctx, input) => {
          const topic = typeof input.topic === 'string' ? input.topic : '';
          if (this.readerOnly) return { text: READER_INSTRUCTIONS };
          // What is on in this project goes with the catalogue.
          if (topic === 'craft') return { topic, text: GUIDE[topic], here: craftView(ctx.model) };
          return GUIDE[topic] ? { topic, text: GUIDE[topic] } : { topics: Object.keys(GUIDE), text: INSTRUCTIONS };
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

  tools(): Array<Record<string, unknown>> {
    return this.room.catalog().filter((tool) => this.actor.roles.some((role) => role !== 'reader') || this.room.ops.get(tool.name)!.reader).map((tool) => ({
      name: tool.name, description: tool.description, inputSchema: tool.inputSchema, annotations: { readOnlyHint: !tool.writes, openWorldHint: false },
    }));
  }

  call(name: string, args: unknown): { content: Array<{ type: 'text'; text: string }>; isError: boolean } {
    try {
      // An answer has to fit. A long scene comes in parts unless the caller says how much it takes.
      const given = (typeof args === 'object' && args !== null ? args : {}) as Record<string, unknown>;
      const result = this.room.call(this.actor, name, name === 'read_scene' && given.max_chars === undefined ? { ...given, max_chars: given.links === true ? 9000 : 24_000 } : given);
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
        if (typeof params?.name !== 'string' || !this.room.ops.has(params.name)) return { jsonrpc: '2.0', id, error: { code: -32602, message: `There is no tool called ${String(params?.name).slice(0, 80)}.` } };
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
