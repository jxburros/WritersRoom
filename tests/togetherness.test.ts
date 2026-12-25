import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openRoom } from '../src/api/index.js';
import { actor } from './helpers.js';

/**
 * Writers Room as Togetherness gives it to agents: through Togetherness's own
 * code, with scripted agents in place of models. It needs a checkout of
 * Togetherness with its dependencies installed, named by TOGETHERNESS_DIR, and
 * a build of this project (npm run build:server). Without them it is skipped.
 */

const TOGETHERNESS = process.env.TOGETHERNESS_DIR ?? path.resolve(import.meta.dirname, '..', '..', 'Togetherness');
const CLI = path.resolve(import.meta.dirname, '..', 'dist', 'cli.js');
const ready = fs.existsSync(path.join(TOGETHERNESS, 'node_modules')) && fs.existsSync(path.join(TOGETHERNESS, 'tests', 'helpers.ts')) && fs.existsSync(CLI);

let h: any;
afterEach(async () => { await h?.close(); h = undefined; });

type Call = { name: string; arguments: Record<string, unknown> };
type Step = (results: Record<string, any>, said: string) => Call | null;

describe.skipIf(!ready)('in a Togetherness run', () => {
  it('is added as a tool, and two agents on their own copies write, review and publish a scene together', async () => {
    const { harness, runEnded } = await import(path.join(TOGETHERNESS, 'tests', 'helpers.ts'));
    const { agentName } = await import(path.join(TOGETHERNESS, 'server', 'fake-provider.ts'));
    const wr = (name: string, args: Record<string, unknown> = {}): Call => ({ name: `writers_room_${name}`, arguments: args });
    const wait: Call = { name: 'finish_turn', arguments: { action: 'wait' } };

    const scripts: Record<string, Step[]> = {
      Ada: [
        () => wr('sign_in', { name: 'Ada' }),
        () => wr('put_records', { records: [
          { type: 'project', title: 'Run fixture' },
          { type: 'object', id: 'cal', kind: 'person', name: 'Cal' },
          { type: 'scene', id: 's1', title: 'The kitchen' },
          { type: 'contract', scene: 's1', requirements: [{ id: 'a', target: 'cal', predicate: 'name_count', min: 1 }, { id: 'b', target: 'cal', predicate: 'physically_present' }] },
        ] }),
        () => wr('claim_work', { scenes: ['s1'] }),
        (results) => wr('submit_draft', { scene: 's1', assignment: results.claim_work.assignment.id, text: 'Cal slid the envelope across the kitchen table.\n\nNobody spoke.', links: [{ target: 'cal', relation: 'acts', quote: 'Cal slid the envelope across the kitchen table' }] }),
        (results) => wr('propose_change', { scene: 's1', revision: results.submit_draft.revision, assignment: results.claim_work.assignment.id }),
        (results) => ({ name: 'post_message', arguments: { body: `READY ${JSON.stringify({ change: results.propose_change.change, link: results.submit_draft.links[0].id })}`, mentions: ['Bo'] } }),
        (_results, said) => (said.includes('APPROVED') ? null : wait),
        (results) => wr('commit_change', { change: results.propose_change.change }),
        () => wr('export', { to_folder: true }),
        () => wr('validate', { scenes: ['s1'], include_passing: true }),
      ],
      Bo: [
        (_results, said) => (said.includes('READY') ? null : wait),
        () => wr('sign_in', { name: 'Bo' }),
        (_results, said) => wr('review_link', { links: [/"link\\?":\\?"(link_[a-z0-9]+)/.exec(said)![1]], disposition: 'accept', reason: 'He is at the table.' }),
        (_results, said) => wr('approve', { change: /"change\\?":\\?"(chg_[a-z0-9]+)/.exec(said)![1], verdict: 'approve' }),
        () => ({ name: 'post_message', arguments: { body: 'APPROVED', mentions: ['Ada'] } }),
      ],
    };

    const brain = (request: any) => {
      const me = agentName(request);
      const names = new Map<string, string>();
      for (const message of request.messages) for (const call of message.tool_calls ?? []) names.set(call.id, call.function.name);
      const results: Record<string, any> = {};
      let done = 0;
      let refused = false;
      for (const message of request.messages) {
        if (message.role !== 'tool') continue;
        const name = names.get(message.tool_call_id) ?? '';
        if (name === 'finish_turn') continue;
        const result = JSON.parse(message.content ?? '{}');
        refused = result.ok === false;
        if (refused) continue;
        done += 1;
        results[name.replace('writers_room_', '')] = result.result ?? result;
      }
      const said = request.messages.map((message: any) => (typeof message.content === 'string' ? message.content : JSON.stringify(message.content))).join('\n');
      // A call refused in the opening round is made again when the agent is next woken.
      if (refused && /"ok":false/.test(String(request.messages.at(-1)?.content ?? ''))) return { toolCalls: [wait] };
      const steps = scripts[me] ?? [];
      // Steps that only wait are passed once what they wait for is there.
      let at = done;
      for (let index = 0, counted = 0; index < steps.length; index += 1) {
        const call = steps[index]!(results, said);
        if (call === null) continue;
        if (call === wait) { at = -1; break; }
        if (counted === done) { at = index; break; }
        counted += 1;
        at = steps.length;
      }
      if (at < 0 || at >= steps.length) return { toolCalls: [wait] };
      return { toolCalls: [steps[at]!(results, said)!] };
    };

    h = await harness({ brain });
    const { id } = await h.api('POST', '/tools', { name: 'Writers Room', command: process.execPath, args: [CLI, 'mcp', '--folder', '{folder}'], endings: [], trusted: true });
    const listed = (await h.api('GET', '/tools')).tools[0];
    expect(listed.tools.map((tool: any) => tool.name)).toEqual(expect.arrayContaining(['get_context', 'submit_draft', 'find_passages', 'commit_change']));
    expect(listed.version).toBe('0.1.0');

    const connection = await h.addConnection('Fake');
    const [ada, bo] = [await h.addAgent('Ada', connection), await h.addAgent('Bo', connection)];
    const started = await h.api('POST', '/runs', { directive: 'Write scene one.', agentIds: [ada, bo], folder: h.folder, tools: { [id]: true } });
    const ended = await runEnded(h, started.id);

    if (process.env.WR_DEBUG) for (const request of h.fake.requests.slice(-2)) console.log(request.messages.filter((message: any) => message.role === "tool").map((message: any) => String(message.content).slice(0, 700)).join("\n---\n"));
    const failed = ended.outsideCalls.filter((entry: any) => entry.failed);
    expect(failed.map((entry: any) => `${entry.agent} ${entry.tool}: ${entry.result}`)).toEqual([]);
    expect(ended.outsideCalls.map((entry: any) => entry.tool.replace('writers_room_', ''))).toEqual(expect.arrayContaining(['put_records', 'submit_draft', 'review_link', 'approve', 'commit_change', 'export']));
    // What each agent's own copy wrote is now in the one working folder, and nothing was dropped on the way.
    const raw = JSON.stringify(h.fake.requests.at(-1));
    expect(raw).not.toContain('not_saved');
    const journal = fs.readdirSync(path.join(h.folder, 'writers-room', 'journal'));
    expect(new Set(journal.map((name) => name.split('-')[0])).size).toBe(2);
    expect(fs.readFileSync(path.join(h.folder, 'writers-room', 'export', 'manuscript.md'), 'utf8')).toContain('Cal slid the envelope');

    // Agents were told what it is, and its tools carry its name.
    const system = JSON.parse(h.fake.rawBodies.find((body: string) => body.includes('You are Ada,'))!);
    expect(system.messages[0].content).toContain('What Writers Room says about itself');
    expect(system.tools.map((tool: any) => tool.function.name)).toContain('writers_room_get_context');

    // The folder is a project that anyone can open: the scene is published, reviewed by the other agent, and passes.
    const room = openRoom(path.join(h.folder, 'writers-room'));
    const ann = actor('Ann');
    const scene = room.call(ann, 'read_scene', { scene: 's1', links: true });
    expect(scene.revision.label).toBe('r1');
    expect(scene.links.find((link: any) => link.relation === 'acts')).toMatchObject({ review: 'accepted', by: 'Ada', reviewed_by: 'Bo', counts: true });
    const findings = room.call(ann, 'validate', { scenes: ['s1'], include_passing: true }).findings;
    expect(findings.map((finding: any) => [finding.item, finding.outcome])).toEqual([['b', 'pass'], ['a', 'pass']]);
    expect(room.call(ann, 'get_history', {}).changes.every((change: any) => change.status === 'applied')).toBe(true);
  }, 120_000);
});
