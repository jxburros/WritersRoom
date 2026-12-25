import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Engine } from '../src/core/engine.js';
import { RoomError } from '../src/core/util.js';
import { actor, cleanUp, share, tempDir } from './helpers.js';

afterEach(cleanUp);
const ann = actor('Ann');
const bo = actor('Bo', ['writer', 'planner']);

describe('the journal and the state built from it', () => {
  it('keeps every version and reads the same from disk again', () => {
    const dir = tempDir();
    const engine = new Engine(dir);
    const made = engine.write(ann, [{ op: 'create', type: 'object', id: 'cal', data: { kind: 'person', name: 'Cal' } }]);
    engine.write(ann, [{ op: 'patch', id: 'cal', set: { name: 'Calvin' }, base: made.tx }], { reason: 'full name' });
    expect(engine.branch().get('cal')?.data.name).toBe('Calvin');
    expect(engine.history('cal').map((version) => version.data.name)).toEqual(['Cal', 'Calvin']);
    const again = new Engine(dir);
    expect(again.branch().get('cal')?.data.name).toBe('Calvin');
    expect(again.snapshot()).toBe(engine.snapshot());
    expect(again.at(made.snapshot).branch('main')!.get('cal')?.data.name).toBe('Cal');
  });

  it('brings two copies to the same state, and rejects the later of two changes to one field on both', () => {
    const [a, b] = [tempDir('a'), tempDir('b')];
    const one = new Engine(a);
    const first = one.write(ann, [{ op: 'create', type: 'object', id: 'cal', data: { kind: 'person', name: 'Cal', note: 'x' } }]);
    share(a, b);
    const two = new Engine(b);
    one.write(ann, [{ op: 'patch', id: 'cal', set: { name: 'Calvin' }, base: first.tx }]);
    two.write(bo, [{ op: 'create', type: 'object', id: 'noah', data: { kind: 'person', name: 'Noah', status: 'proposed' } }]);
    two.write(actor('Cy', ['planner']), [{ op: 'patch', id: 'cal', set: { note: 'y' }, base: first.tx }]);
    two.write(actor('Di', ['planner']), [{ op: 'patch', id: 'cal', set: { name: 'Caleb' }, base: first.tx }]);
    share(a, b);
    one.sync();
    two.sync();
    const [left, right] = [one.branch().get('cal')!.data, two.branch().get('cal')!.data];
    expect(left).toEqual(right);
    expect(left.note).toBe('y');
    expect(one.snapshot()).toBe(two.snapshot());
    const lost = [...one.notices(ann), ...two.notices(actor('Di', ['planner']))];
    expect(lost).toHaveLength(1);
    expect(lost[0]!.code).toBe('conflict');
    expect(one.branch().get('noah')?.data.name).toBe('Noah');
  });

  it('does a request with a key once, and refuses the key for another request', () => {
    const engine = new Engine(tempDir());
    const ops = [{ op: 'create' as const, type: 'object', id: 'cal', data: { name: 'Cal' } }];
    const first = engine.write(ann, ops, { key: 'k1', hash: 'h1' });
    const again = engine.write(ann, ops, { key: 'k1', hash: 'h1' });
    expect(again).toMatchObject({ tx: first.tx, replayed: true });
    expect(engine.log()).toHaveLength(1);
    expect(() => engine.write(ann, ops, { key: 'k1', hash: 'h2' })).toThrow(RoomError);
  });

  it('holds rules about who may change what', () => {
    const engine = new Engine(tempDir());
    engine.write(ann, [{ op: 'create', type: 'fact', id: 'f1', data: { authority: 'fixed', status: 'accepted' } }]);
    expect(() => engine.write(bo, [{ op: 'patch', id: 'f1', set: { value: 2 } }])).toThrow('fixed');
    expect(() => engine.write(actor('Rae', ['reader']), [{ op: 'create', type: 'object', id: 'x', data: {} }])).toThrow('reader');
    const made = engine.write(bo, [{ op: 'create', type: 'fact', id: 'f2', data: { status: 'inferred' } }]);
    expect(() => engine.write({ ...bo, roles: ['reviewer'] }, [{ op: 'patch', id: 'f2', set: { status: 'accepted' }, base: made.tx }])).toThrow('someone else');
    engine.write(actor('Rev', ['reviewer']), [{ op: 'patch', id: 'f2', set: { status: 'accepted' }, base: made.tx }]);
    expect(engine.branch().get('f2')?.data.status).toBe('accepted');
  });

  it('reserves work for one actor at a time', () => {
    let now = 1000;
    const engine = new Engine(tempDir(), { now: () => now });
    engine.write(ann, [{ op: 'create', type: 'scene', id: 's14', data: {} }]);
    engine.write(bo, [{ op: 'lease', id: 'l1', scope: ['s14'], until: 5000 }]);
    const cy = actor('Cy', ['writer']);
    expect(() => engine.write(cy, [{ op: 'lease', id: 'l2', scope: ['s14'], until: 9000 }])).toThrow('Bo has reserved');
    expect(() => engine.write(cy, [{ op: 'create', type: 'revision', id: 'r1', data: { scene: 's14', blocks: [] } }])).toThrow('reserved');
    now = 6000;
    engine.write(cy, [{ op: 'create', type: 'revision', id: 'r1', data: { scene: 's14', blocks: [] } }]);
  });

  it('keeps branches apart', () => {
    const engine = new Engine(tempDir());
    engine.write(ann, [{ op: 'create', type: 'object', id: 'cal', data: { name: 'Cal' } }]);
    engine.write(ann, [{ op: 'branch', name: 'what-if', from: 'main' }, { op: 'patch', id: 'cal', set: { name: 'Calla' } }], { branch: 'what-if' });
    expect(engine.branch().get('cal')?.data.name).toBe('Cal');
    expect(engine.branch('what-if').get('cal')?.data.name).toBe('Calla');
  });

  it('cannot be read or forged without the key once sealed', () => {
    const dir = tempDir();
    const engine = new Engine(dir, { seal: 'open sesame' });
    engine.write(ann, [{ op: 'create', type: 'object', id: 'secret', data: { name: 'The maker of the seal' } }]);
    const [file] = fs.readdirSync(path.join(dir, 'journal'));
    expect(fs.readFileSync(path.join(dir, 'journal', file!), 'utf8')).not.toContain('maker');
    expect(() => new Engine(dir)).toThrow('sealed');
    expect(() => new Engine(dir, { seal: 'wrong' })).toThrow('another key');
    fs.writeFileSync(path.join(dir, 'journal', 'forged00-0001.jsonl'), `${JSON.stringify({ wr: 1, writer: 'forged00', segment: 1 })}\n${JSON.stringify({ writer: 'forged00', n: 1, clock: 9, seen: {}, ts: 1, actor: ann, branch: 'main', ops: [{ op: 'delete', id: 'secret' }] })}\n`);
    const again = new Engine(dir, { seal: 'open sesame' });
    expect(again.branch().get('secret')?.data.name).toContain('maker');
    expect([...again.journal.problems.values()].join()).toContain('not sealed');
  });

  it('starts a new file when one is full, and puts right a file of its own that somebody changed', () => {
    const dir = tempDir();
    const engine = new Engine(dir, { segmentBytes: 600 });
    for (let n = 0; n < 6; n += 1) engine.write(ann, [{ op: 'create', type: 'object', id: `o${n}`, data: { name: 'x'.repeat(200) } }]);
    const files = fs.readdirSync(path.join(dir, 'journal')).sort();
    expect(files.length).toBeGreaterThan(2);
    for (const file of files) expect(fs.statSync(path.join(dir, 'journal', file)).size).toBeLessThan(900);
    fs.writeFileSync(path.join(dir, 'journal', files[0]!), 'gone\n');
    engine.sync();
    engine.write(ann, [{ op: 'create', type: 'object', id: 'last', data: {} }]);
    expect(new Engine(dir).branch().all('object')).toHaveLength(7);
  });
});
