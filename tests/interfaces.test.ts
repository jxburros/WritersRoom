import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { afterEach, describe, expect, it } from 'vitest';
import { agentActor, parseArgs, projectDir } from '../src/cli.js';
import { serve, type Served } from '../src/http.js';
import { ACTION_TOOL, McpServer } from '../src/mcp.js';
import { actor, cleanUp, tempDir } from './helpers.js';

/** The two ways in from outside: the MCP program and the HTTP API. */

let served: Served | undefined;
afterEach(async () => { await served?.close(); served = undefined; cleanUp(); });

const server = (dir: string, args: string[] = []) => new McpServer(dir, agentActor(parseArgs(['mcp', ...args])));
const ask = (mcp: McpServer, id: number, method: string, params?: unknown) => mcp.handle({ jsonrpc: '2.0', id, method, params }) as any;
// An operation by name, through the tool it belongs to.
const tool = (mcp: McpServer, name: string, args: Record<string, unknown> = {}) => { const answer = ask(mcp, 1, 'tools/call', ACTION_TOOL[name] ? { name: ACTION_TOOL[name], arguments: { action: name, options: args } } : { name, arguments: args }).result; return { failed: answer.isError, ...JSON.parse(answer.content[0].text) }; };

describe('the MCP program', () => {
  it('shakes hands, lists its tools in a form every provider takes, and answers calls', () => {
    const mcp = server(tempDir());
    const hello = ask(mcp, 1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }).result;
    expect(hello).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'Writers Room' }, capabilities: { tools: {} } });
    expect(hello.instructions.length).toBeLessThan(4000);
    expect(mcp.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    expect(ask(mcp, 2, 'ping').result).toEqual({});
    expect(ask(mcp, 3, 'sampling/createMessage').error.code).toBe(-32601);

    const { tools } = ask(mcp, 4, 'tools/list').result;
    expect(tools.length).toBeLessThanOrEqual(60);
    for (const one of tools) {
      expect(one.name, one.name).toMatch(/^[a-z_]{3,40}$/);
      expect(one.description.length, one.name).toBeGreaterThan(20);
      expect(one.description.length, one.name).toBeLessThan(3000);
      expect(one.inputSchema.type, one.name).toBe('object');
      // No unions or references: Togetherness would have to flatten them, and some providers refuse them.
      expect(JSON.stringify(one.inputSchema), one.name).not.toMatch(/\$ref|anyOf|oneOf|allOf|"type":\[/);
    }
    // What they cost is held to a baseline: tests/mcp-surface.test.ts.
    expect(tools.map((one: any) => one.name)).toEqual(['project', 'read', 'draft', 'review', 'check', 'change', 'guide']);

    expect(tool(mcp, 'put_records', { records: [{ type: 'object', kind: 'person', name: 'Cal' }, { type: 'scene', title: 'One' }] })).toMatchObject({ failed: false, records: [{ id: 'cal', made: true }, { id: 's1', made: true }] });
    expect(tool(mcp, 'read_scene', { scene: 'nope' })).toMatchObject({ failed: true, code: 'not_found' });
    expect(ask(mcp, 5, 'tools/call', { name: 'no_such_tool', arguments: {} }).error.code).toBe(-32602);
    expect(tool(mcp, 'guide', { topic: 'contracts' }).text).toContain('physically_present');
  });

  it('gives a few tools, each an action with its options, and the detail only when it is asked for', () => {
    const mcp = server(tempDir());
    const call = (name: string, args: Record<string, unknown>) => { const answer = ask(mcp, 1, 'tools/call', { name, arguments: args }).result; return { failed: answer.isError, ...JSON.parse(answer.content[0].text) }; };
    // A wrong field brings back everything the action takes.
    const wrong = call('draft', { action: 'claim_work', options: { scene: 's1' } });
    expect(wrong).toMatchObject({ failed: true, code: 'invalid', detail: { action: 'claim_work', options: { type: 'object' } } });
    expect(wrong.detail.options.properties).toHaveProperty('scenes');
    // An action that belongs to another tool says which.
    expect(call('read', { action: 'submit_draft', options: {} })).toMatchObject({ failed: true, message: expect.stringContaining('submit_draft is an action of draft') });
    expect(ask(mcp, 2, 'tools/call', { name: 'put_records', arguments: {} }).error.message).toContain('put_records is an action of project');
    // The guide gives an action in full.
    expect(call('guide', { topic: 'submit_draft' })).toMatchObject({ action: 'submit_draft', tool: 'draft', options: { properties: { scene: { type: 'string' } } } });
    // Fields beside options are taken as meant.
    expect(call('project', { action: 'put_records', records: [{ type: 'scene', title: 'One' }] })).toMatchObject({ failed: false, records: [{ id: 's1' }] });
  });

  it('takes who the caller is from how it was started, and a name once', () => {
    const dir = tempDir();
    const mcp = server(dir);
    expect(tool(mcp, 'get_project').you).toMatchObject({ roles: ['writer', 'planner', 'reviewer'], kind: 'agent' });
    expect(tool(mcp, 'sign_in', { name: 'Ada Lovelace' }).you).toMatchObject({ id: 'agent-ada-lovelace', name: 'Ada Lovelace' });
    expect(tool(mcp, 'sign_in', { name: 'Somebody Else' })).toMatchObject({ failed: true, code: 'forbidden' });
    tool(mcp, 'put_records', { records: [{ type: 'scene', id: 's1' }] });
    const claimed = tool(mcp, 'claim_work', { scenes: ['s1'] });
    // The same agent in a later session has its work back.
    const later = server(dir);
    tool(later, 'sign_in', { name: 'Ada Lovelace' });
    expect(tool(later, 'list_work', { mine: true }).assignments).toMatchObject([{ id: claimed.assignment.id }]);

    const named = server(dir, ['--actor', 'Bo', '--role', 'reviewer']);
    expect(tool(named, 'get_project').you).toMatchObject({ id: 'agent-bo', name: 'Bo', roles: ['reviewer'] });
    expect(tool(named, 'sign_in', { name: 'Ada Lovelace' })).toMatchObject({ failed: true });

    const reader = server(dir, ['--role', 'reader', '--through', 's1']);
    // A reader is offered only the actions a reader may take.
    const offered = ask(reader, 1, 'tools/list').result.tools.flatMap((one: any) => one.inputSchema.properties.action?.enum ?? []);
    expect(offered).toEqual(expect.arrayContaining(['read_scene', 'search', 'file_report', 'get_project']));
    expect(offered).not.toEqual(expect.arrayContaining(['find_passages']));
    expect(tool(reader, 'find_passages', { target: 'x' })).toMatchObject({ failed: true, code: 'invalid' });
    expect(() => agentActor(parseArgs(['mcp', '--role', 'emperor']))).toThrow('no role');
    expect(() => projectDir(parseArgs(['mcp', '--dir', '../elsewhere']))).toThrow('inside');
  });

  it('runs as a program over its own input and output, one message a line, and stops when its input ends', async () => {
    const cli = path.resolve(import.meta.dirname, '..', 'dist', 'cli.js');
    if (!fs.existsSync(cli)) return;
    const folder = tempDir();
    const child = spawn(process.execPath, [cli, 'mcp', '--folder', folder], { stdio: 'pipe' });
    const lines = readline.createInterface({ input: child.stdout });
    const answers: any[] = [];
    lines.on('line', (line) => answers.push(JSON.parse(line)));
    const send = (message: unknown) => child.stdin.write(`${JSON.stringify(message)}\n`);
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: { roots: {} }, clientInfo: { name: 'Togetherness', version: '1' } } });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'project', arguments: { action: 'put_records', options: { records: [{ type: 'scene', title: 'One' }] } } } });
    child.stdin.write('not json\n');
    child.stdin.end();
    const code = await new Promise((resolve) => child.once('close', resolve));
    expect(code).toBe(0);
    expect(answers.map((answer) => answer.id)).toEqual([1, 2, null]);
    expect(JSON.parse(answers[1].result.content[0].text).records[0].id).toBe('s1');
    // What it wrote is in the folder it was given, as text.
    const journal = path.join(folder, 'writers-room', 'journal');
    expect(fs.readdirSync(journal)).toHaveLength(1);
    expect(fs.readFileSync(path.join(journal, fs.readdirSync(journal)[0]!), 'utf8')).toContain('"title":"One"');
  });
});

describe('the HTTP API', () => {
  it('needs a token, takes the caller from it, and answers with a status that says what went wrong', async () => {
    const dir = tempDir();
    const tokens = path.join(tempDir('tokens'), 'tokens.json');
    fs.writeFileSync(tokens, JSON.stringify([{ token: 'ada-0123456789abcdef', name: 'Ada', roles: ['writer'] }, { token: 'rae-0123456789abcdef', name: 'Rae', roles: ['reader'], through: 's1' }]));
    served = await serve(dir, { port: 0, open: false, quiet: true, author: actor('Ann'), tokens });
    const post = async (operation: string, body: unknown, token = served!.token, headers: Record<string, string> = {}) => {
      const response = await fetch(`${served!.url}api/v1/${operation}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, ...headers }, body: JSON.stringify(body) });
      return { status: response.status, ...(await response.json() as any) };
    };
    expect((await fetch(`${served.url}api/v1/get_project`, { method: 'POST', body: '{}' })).status).toBe(401);
    // A page elsewhere that has this computer's address under its own name gets nothing.
    expect(await new Promise((resolve) => http.get({ host: '127.0.0.1', port: served!.port, path: '/session', headers: { Host: 'evil.example' } }, (response) => { response.resume(); resolve(response.statusCode); }))).toBe(403);
    expect((await fetch(`${served.url}api/v1/get_project`, { method: 'POST', headers: { Authorization: `Bearer ${served.token}`, Origin: 'https://evil.example' }, body: '{}' })).status).toBe(403);
    // The key is never handed to whoever asks. With it, the app learns who it is.
    expect((await fetch(`${served.url}session`)).status).toBe(401);
    const session = await (await fetch(`${served.url}session`, { headers: { Authorization: `Bearer ${served.token}` } })).json() as any;
    expect(session).toMatchObject({ you: { name: 'Ann' }, api: 1 });
    expect(session.token).toBeUndefined();
    // Requests that cannot be read get an answer and do not stop the app.
    for (const [path, headers] of [['/session', { Origin: 'null' }], ['//', {}], ['/%', {}]] as const) expect([400, 401, 403, 200]).toContain((await fetch(`${served.url.slice(0, -1)}${path}`, { headers })).status);
    expect((await fetch(`${served.url}api/v1/head`, { headers: { Authorization: `Bearer ${served.token}` } })).status).toBe(200);
    const listed = await (await fetch(`${served.url}api/v1/`, { headers: { Authorization: `Bearer ${served.token}` } })).json() as any;
    expect(listed.operations.map((one: any) => one.name)).toEqual(expect.arrayContaining(['get_context', 'commit_change']));

    expect(await post('put_records', { records: [{ type: 'object', kind: 'person', name: 'Cal' }, { type: 'scene', id: 's1' }, { type: 'scene', id: 's2' }] })).toMatchObject({ status: 200, ok: true });
    expect(await post('import_text', { scene: 's1', text: 'Cal waited.' })).toMatchObject({ status: 200 });
    expect(await post('import_text', { scene: 's2', text: 'Cal left.' })).toMatchObject({ status: 200 });
    // The body cannot say who the caller is.
    expect(await post('get_project', { actor: { roles: ['author'] }, roles: ['author'] }, 'ada-0123456789abcdef')).toMatchObject({ status: 200, you: { name: 'Ada', roles: ['writer'] } });
    expect(await post('put_records', { records: [{ type: 'project', title: 'Mine now' }] }, 'ada-0123456789abcdef')).toMatchObject({ status: 403, ok: false, error: { code: 'forbidden' } });
    expect(await post('read_scene', { scene: 's2' }, 'rae-0123456789abcdef')).toMatchObject({ status: 404 });
    expect(await post('read_scene', { scene: 's1' }, 'rae-0123456789abcdef')).toMatchObject({ status: 200, blocks: [{ text: 'Cal waited.' }] });
    expect(await post('validate', {}, 'rae-0123456789abcdef')).toMatchObject({ status: 403 });
    expect(await post('read_scene', { scene: 'nope' })).toMatchObject({ status: 404, error: { code: 'not_found' } });
    expect(await post('add_links', { scene: 's1', links: [{ target: 'cal', relation: 'present', quote: 'not in the text' }] })).toMatchObject({ status: 200, unresolved: [{ index: 0 }] });
    expect(await post('no_such', {})).toMatchObject({ status: 404 });
    expect((await fetch(`${served.url}api/v1/get_project`, { method: 'POST', headers: { Authorization: `Bearer ${served.token}` }, body: '{not json' })).status).toBe(400);

    // The same key twice is one change; the same key for something else is refused.
    const once = await post('put_records', { records: [{ type: 'object', kind: 'place', name: 'The mill' }] }, served.token, { 'Idempotency-Key': 'k-1' });
    const twice = await post('put_records', { records: [{ type: 'object', kind: 'place', name: 'The mill' }] }, served.token, { 'Idempotency-Key': 'k-1' });
    expect(twice.tx).toBe(once.tx);
    expect(await post('put_records', { records: [{ type: 'object', kind: 'place', name: 'The inn' }] }, served.token, { 'Idempotency-Key': 'k-1' })).toMatchObject({ status: 409, error: { code: 'key_reuse' } });
    expect((await post('get_records', { type: 'object', kind: 'place' })).records).toHaveLength(1);

    const head = await (await fetch(`${served.url}api/v1/head`, { headers: { Authorization: `Bearer ${served.token}` } })).json() as any;
    expect(head.snapshot).toBe(served.room.engine.snapshot());
    const packed = await fetch(`${served.url}api/v1/package`, { headers: { Authorization: `Bearer ${served.token}` } });
    expect((await packed.json() as any).format).toBe('writers-room-package');
    expect((await fetch(`${served.url}api/v1/package`, { headers: { Authorization: 'Bearer ada-0123456789abcdef' } })).status).toBe(403);
  });
});
