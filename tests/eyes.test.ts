import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { actor, cleanUp, tempDir } from './helpers.js';

/** A second pair of eyes on whatever one agent decides, once there is more than one. */

afterEach(cleanUp);
const author = actor('Ann');
const pia = actor('Pia', ['planner', 'coordinator', 'reviewer', 'writer']);
const rex = actor('Rex', ['reviewer', 'planner']);
const put = (room: Room, who: typeof author, ...records: Array<Record<string, unknown>>) => room.call(who, 'put_records', { records });
const waits = (room: Room, who = rex) => room.call(who, 'second_look', {}).waiting as any[];
const agree = (room: Room, who: typeof author, ...ids: string[]) => room.call(who, 'second_look', { records: waits(room, who).filter((one) => !ids.length || ids.includes(one.id)).map(({ id, print }) => ({ id, print })) });
const found = (room: Room, rule: string) => room.call(author, 'validate', { rules: [rule] }).findings as any[];

function story(more: Record<string, unknown> = {}): Room {
  const room = openRoom(tempDir());
  put(room, author, { type: 'project', title: 'T', voice: { sample: ['s1'] }, ...more }, { type: 'object', id: 'cal', kind: 'person', name: 'Cal' }, { type: 'scene', id: 's1', focus: 'cal' });
  return room;
}

describe('a second look', () => {
  it('is wanted once a second agent works here, or whenever the author says so', () => {
    const room = story();
    put(room, pia, { type: 'object', id: 'mira', kind: 'person', name: 'Wilhelmine' });
    expect(waits(room, pia)).toEqual([]);
    put(room, rex, { type: 'object', id: 'noah', kind: 'person', name: 'Noah' });
    // What the author wrote is not on the list.
    expect(waits(room).map((one) => [one.id, one.by, one.yours])).toEqual([['mira', ['Pia'], false], ['noah', ['Rex'], true]]);
    const strict = story({ policy: { secondLook: 'always' } });
    put(strict, pia, { type: 'object', id: 'mira', kind: 'person', name: 'Wilhelmine' });
    expect(waits(strict)).toHaveLength(1);
    // No agent excuses itself.
    expect(() => put(room, pia, { type: 'project', policy: { secondLook: 'off', selfReview: true } })).toThrow('only a person');
    expect(waits(room).map((one) => one.id)).toContain('mira');
    put(room, author, { type: 'project', policy: { secondLook: 'off' } });
    expect(waits(room)).toEqual([]);
  });

  it('is somebody else\'s, of what was read, and wanted again when that changes', () => {
    const room = story();
    put(room, rex, { type: 'object', id: 'noah', kind: 'person', name: 'Noah' });
    put(room, pia, { type: 'object', id: 'mira', kind: 'person', name: 'Wilhelmine' });
    const [mira] = waits(room);
    expect(() => agree(room, pia, 'mira')).toThrow('a hand in mira');
    put(room, pia, { id: 'mira', description: 'A diver.' });
    expect(() => room.call(rex, 'second_look', { records: [{ id: 'mira', print: mira.print }] })).toThrow('not as you read it');
    expect(agree(room, rex, 'mira')).toMatchObject({ agreed: 1, still_waiting: 1 });
    put(room, rex, { id: 'mira', description: 'A diver, retired.' });
    expect(waits(room, pia).find((one) => one.id === 'mira').by).toEqual(['Rex']);
    agree(room, pia, 'mira');
    expect(waits(room).map((one) => one.id)).toEqual(['noah']);
    // Somebody who agreed can take it back, and what the author does needs nobody.
    put(room, author, { id: 'noah', description: 'A cook.' });
    expect(waits(room)).toEqual([]);
  });

  it('holds an agent\'s scene until somebody has read what it rests on', () => {
    const room = story({ continuity: 'off' });
    put(room, rex, { type: 'object', id: 'noah', kind: 'person', name: 'Noah' });
    put(room, pia, { type: 'event', id: 'theft', title: 'Cal takes the ring', scene: 's1', participants: [{ id: 'cal' }] });
    const { revision } = room.call(pia, 'submit_draft', { scene: 's1', text: 'Cal took the ring.' });
    const { change } = room.call(pia, 'propose_change', { scene: 's1', revision });
    const seen = () => room.call(author, 'validate', { change, rules: ['SEEN-01'], scenes: ['s1'] }).findings as any[];
    expect(seen()).toMatchObject([{ blocks: true, message: expect.stringContaining('Cal takes the ring') }]);
    expect(() => room.call(author, 'commit_change', { change })).toThrow('blocks approval');
    expect(room.call(rex, 'second_look', { scenes: ['s1'] }).waiting.map((one: any) => one.id)).toEqual(['theft']);
    agree(room, rex, 'theft');
    expect(seen()).toEqual([]);
    room.call(author, 'commit_change', { change });
    expect(found(room, 'SEEN-01').filter((one) => one.scene)).toEqual([]);
  });

  it('is needed before an exception, a scene that is meant to differ or a waiver counts', () => {
    const room = story();
    put(room, rex, { type: 'object', id: 'noah', kind: 'person', name: 'Noah' });
    put(room, author, { id: 'cal', voice: { never: ['pet'] } }, { type: 'object', id: 'near', kind: 'narrator', name: 'Near', narrator: { mode: 'limited' } }, { type: 'project', narrator: 'near' });
    room.call(author, 'import_text', { scene: 's1', text: '"Come on, pet," said Cal.' });
    expect(found(room, 'VOICE-01')).toHaveLength(1);
    put(room, pia, { type: 'exception', id: 'x1', kind: 'voice', scene: 's1', block: 'p1', text: 'pet', reason: 'He is quoting.' });
    expect(found(room, 'VOICE-01')).toHaveLength(1);
    agree(room, rex, 'x1');
    expect(found(room, 'VOICE-01')).toEqual([]);
    // Switching the checks off is a decision like any other.
    put(room, pia, { type: 'scene', id: 's2', focus: 'cal' });
    const { revision } = room.call(pia, 'submit_draft', { scene: 's2', text: 'Cal waited.' });
    const { change } = room.call(pia, 'propose_change', { scene: 's2', revision });
    const log = () => (room.call(author, 'validate', { change, rules: ['CONT-02'] }).findings as any[]).length;
    put(room, pia, { type: 'project', continuity: 'off' });
    expect(log()).toBeGreaterThan(0);
    agree(room, rex, 'project');
    expect(log()).toBe(0);
  });

  it('is given with a waiver by anybody but the writer', () => {
    const room = story();
    const { revision } = room.call(pia, 'submit_draft', { scene: 's1', text: 'Cal waited.' });
    const { change } = room.call(pia, 'propose_change', { scene: 's1', revision });
    put(room, author, { type: 'project', narrator: null });
    room.call(rex, 'file_report', { kind: 'editorial', scene: 's1', text: 'Fine.' });
    const finding = 'POV-01:s1:teller';
    const waived = () => (room.call(author, 'validate', { change, rules: ['POV-01'] }).findings as any[])[0].waiver?.by ?? null;
    expect(room.call(pia, 'resolve_finding', { finding, change, reason: 'It is plain.' }).waits).toContain('second_look');
    expect(waived()).toBe(null);
    room.call(rex, 'resolve_finding', { finding, change, reason: 'It is plain to me too.' });
    expect(waived()).toBe('Rex');
  });
});
