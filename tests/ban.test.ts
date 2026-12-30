import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { BANNED_PHRASES, phrasesIn } from '../src/core/craft/phrases.js';
import { actor, cleanUp, tempDir } from './helpers.js';

afterEach(cleanUp);
const author = actor('Ann');
const wendy = actor('Wendy', ['writer', 'planner', 'reviewer']);
const proxy = actor('Proxy', ['author', 'coordinator', 'planner', 'writer', 'reviewer'], 'agent');
const person = (name: string) => ({ type: 'object', kind: 'person', name });
const found = (text: string) => phrasesIn([{ id: 'p1', text }]).map((hit) => hit.phrase.id);

function story(vision?: Record<string, unknown>): Room {
  const room = openRoom(tempDir());
  room.call(author, 'put_records', { records: [{ type: 'project', title: 'T', ...(vision ? { vision } : {}) }, { type: 'scene', id: 's1' }, { type: 'scene', id: 's2' }] });
  return room;
}
const banned = (room: Room, text: string, scene = 's1') => room.call(wendy, 'submit_draft', { scene, text }).checks.findings.filter((one: any) => one.rule === 'BAN-01');

describe('the list of banned phrases', () => {
  it('finds the stock phrase and not the ordinary words it is made of', () => {
    expect(found('She let out a breath she didn\u2019t know she\u2019d been holding.'.replace('\u2019', "'").replace('\u2019', "'"))).toEqual(['breath_not_knowing']);
    expect(found('It was a testament to his patience. The air was thick with smoke.')).toEqual(['testament_to', 'air_thick_with']);
    expect(found('He couldn\'t help but laugh. Her mind raced.')).toEqual(['couldnt_help_but', 'mind_raced']);
    expect(found('She took a breath. The air was cold. He testified. They danced. A wave hit the boat.')).toEqual([]);
    expect(BANNED_PHRASES.length).toBeGreaterThan(30);
    expect(new Set(BANNED_PHRASES.map((one) => one.id)).size).toBe(BANNED_PHRASES.length);
  });
});

describe('the ban list gives way only to a person', () => {
  it('blocks a banned phrase in the narration and in speech', () => {
    const room = story();
    expect(banned(room, 'The tension was palpable.')).toMatchObject([{ severity: 'block', outcome: 'fail' }]);
    expect(banned(room, '\u201cAt the end of the day, it\u2019s a pie,\u201d said Bob.', 's2')).toMatchObject([{ key: 'BAN-01:s2:phrase.end_of_day' }]);
    expect(banned(room, 'The tension in the room was a wire.')).toEqual([]);
    const draft = room.call(wendy, 'submit_draft', { scene: 's1', text: 'A shiver ran down her spine.' });
    expect(() => room.call(author, 'commit_change', { scene: 's1', revision: draft.revision })).toThrow();
  });

  it('frees a phrase a person asked for, and not one an agent acting as the author asked for', () => {
    const room = story({ phrases: ['end_of_day'] });
    expect(banned(room, '\u201cAt the end of the day,\u201d Bob said.')).toEqual([]);
    expect(() => room.call(proxy, 'put_records', { records: [{ type: 'project', vision: { phrases: ['end_of_day', 'testament_to'] } }] })).toThrow(/Only a person/);
    expect(banned(room, 'A testament to Bob.')).toHaveLength(1);
  });

  it('refuses an agent acting as the author that asks for a banned name, and does not count one it slipped in', () => {
    const room = story();
    expect(() => room.call(proxy, 'put_records', { records: [{ type: 'project', vision: { names: ['Elara'] } }] })).toThrow(/Only a person/);
    expect(() => room.call(proxy, 'put_records', { records: [person('Elara')] })).toThrow('Elara');
    // What the human author lists stays free; another part of the vision changed by an agent leaves it so.
    room.call(author, 'put_records', { records: [{ type: 'project', vision: { names: ['Elara'] } }] });
    room.call(proxy, 'put_records', { records: [{ type: 'project', vision: { tone: ['dry'] } }] });
    room.call(proxy, 'put_records', { records: [person('Elara')] });
    expect(room.call(wendy, 'check_names', { names: ['Elara', 'Kael'] }).names.map((one: any) => one.free)).toEqual([true, false]);
  });

  it('lets no agent waive the ban list, nor allow a phrase in one passage', () => {
    const room = story();
    const draft = room.call(wendy, 'submit_draft', { scene: 's1', text: 'Elara stood. The tension was palpable.' });
    const keys = draft.checks.findings.filter((one: any) => one.rule === 'NAME-01' || one.rule === 'BAN-01').map((one: any) => one.key);
    expect(keys).toHaveLength(2);
    const change = room.call(wendy, 'propose_change', { scene: 's1', revision: draft.revision }).change;
    for (const key of keys) expect(() => room.call(proxy, 'resolve_finding', { finding: key, change, disposition: 'waive', reason: 'fine' })).toThrow(/ban list/);
    expect(() => room.call(proxy, 'put_records', { records: [{ type: 'exception', kind: 'phrase', scene: 's1', reason: 'Bob talks like that.' }] })).toThrow(/only a person/);
    // A person may allow it in one passage: a character who talks in clich\u00e9s on purpose.
    room.call(author, 'put_records', { records: [{ type: 'exception', kind: 'phrase', scene: 's2', text: 'at the end of the day', reason: 'Bob talks in clich\u00e9s.' }] });
    expect(banned(room, '\u201cAt the end of the day,\u201d said Bob.', 's2')).toEqual([]);
  });

  it('lets a person write a banned phrase, and does not let correcting an agent\u2019s draft free one', () => {
    const room = story();
    room.call(author, 'import_text', { scene: 's1', text: 'At the end of the day, the pier burned.' });
    expect(room.call(author, 'validate', { rules: ['BAN-01'] }).findings).toEqual([]);
    const draft = room.call(wendy, 'submit_draft', { scene: 's2', text: 'Her mind raced .' });
    const mended = room.call(author, 'submit_draft', { scene: 's2', base: draft.revision, text: 'Her mind raced.' });
    expect(mended.checks.findings.filter((one: any) => one.rule === 'BAN-01').map((one: any) => one.key)).toEqual(['BAN-01:s2:phrase.mind_raced']);
  });

  it('checks a passage before it is sent', () => {
    const room = story({ phrases: ['mind_raced'] });
    const answer = room.call(wendy, 'check_names', { text: 'Her mind raced. It was a testament to nothing.' });
    expect(answer.free).toBe(false);
    expect(answer.phrases.map((one: any) => one.id)).toEqual(['testament_to']);
    expect(room.call(wendy, 'check_names', { kind: 'phrases' }).phrases.find((one: any) => one.id === 'mind_raced').asked_for).toBe(true);
  });
});
