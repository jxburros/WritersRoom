import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { ASKED } from '../src/core/craft/names.js';
import { bannedNames, NAME_KINDS, namesInName, namesInText } from '../src/core/names.js';
import { actor, cleanUp, tempDir } from './helpers.js';

afterEach(cleanUp);
const author = actor('Ann');
const wendy = actor('Wendy', ['writer', 'planner']);
const proxy = actor('Proxy', ['author'], 'agent');
const found = (text: string) => namesInText(text).map((hit) => hit.banned.name);
const checks = (room: Room, scenes: string[] = []) => room.call(author, 'validate', { rules: ['NAME-01'], scenes }).findings as any[];
const person = (name: string, more = {}) => ({ type: 'object', kind: 'person', name, ...more });

function story(vision?: Record<string, unknown>): Room {
  const room = openRoom(tempDir());
  room.call(author, 'put_records', { records: [{ type: 'project', title: 'T', ...(vision ? { vision } : {}) }, { type: 'scene', id: 's1' }, { type: 'scene', id: 's2' }] });
  return room;
}

describe('the list of banned names', () => {
  it('holds two hundred of every kind from each model asked', () => {
    expect(ASKED).toHaveLength(4);
    for (const list of ASKED) for (const kind of NAME_KINDS) expect(new Set(list[kind]!.split('|')).size, kind).toBe(200);
    expect(bannedNames().length).toBeGreaterThan(2500);
  });

  it('finds names by their capitals, whole, with what is joined to them', () => {
    expect(found('Elara\u2019s hand shook. Dr. Elara Voss nodded.')).toEqual(['Elara', 'Elara Voss']);
    expect(found('ELARA (V.O.)')).toEqual(['Elara']);
    expect(found('Elaraine wore a veil. The long night ended.')).toEqual([]);
    expect(found('They spoke of the Long Night, and of St. Jude\u2019s Hospital.')).toEqual(['The Long Night', "St. Jude's Hospital"]);
    // Two sentences are not one name.
    expect(found('He was Marcus. Chen left.')).toEqual(['Marcus', 'Chen']);
  });

  it('takes an ordinary word for a name only where it looks like one', () => {
    expect(found('Stone by stone. Frost lay on the field. \u201cHazel eyes,\u201d he said. In June it rained. She asked Mother.')).toEqual([]);
    expect(found('He met Daniel Stone. After the Fall, nobody sang.')).toEqual(['Daniel', 'Stone', 'The Fall']);
  });

  it('judges any part of a person\u2019s name, and a description not at all', () => {
    expect(namesInName('Inspector Voss', 'person').map((one) => one.name)).toEqual(['Voss']);
    expect(namesInName('Wilfred Stone', 'person').map((one) => one.name)).toEqual(['Stone']);
    expect(namesInName('The lighthouse', 'place')).toEqual([]);
    expect(namesInName('The Lighthouse', 'place')).toHaveLength(1);
    // ADAM is a machine on the list; Adam is a man.
    expect(namesInName('ADAM', 'other')).toHaveLength(1);
    expect(namesInName('Adam Quigg', 'person')).toEqual([]);
    expect(found('Adam slept. Undercroft and cellar were dry. Wyvern scales.')).toEqual([]);
    expect(namesInName('Stone Bridge Road', 'place')).toEqual([]);
  });
});

describe('banned names in a project', () => {
  it('refuses them from an agent, whatever its role, in every way a record is made', () => {
    const room = story();
    for (const who of [wendy, proxy]) expect(() => room.call(who, 'put_records', { records: [person('Elara Quigg')] })).toThrow('Elara');
    expect(() => room.call(wendy, 'put_records', { records: [person('Bettina', { aliases: ['Lyra'] })] })).toThrow('Lyra');
    expect(() => room.call(wendy, 'submit_draft', { scene: 's1', text: 'Rain.', records: [person('Kael')] })).toThrow('Kael');
    expect(() => room.call(wendy, 'propose_change', { records: [{ type: 'object', kind: 'place', name: 'Eldoria' }] })).toThrow('Eldoria');
    const made = room.call(wendy, 'put_records', { records: [person('Bettina')] }).records[0].id;
    expect(() => room.call(wendy, 'put_records', { records: [{ id: made, name: 'Mira' }] })).toThrow('Mira');
    // A clue or a theme is named for the plan, not in the story.
    room.call(wendy, 'put_records', { records: [{ type: 'object', kind: 'theme', name: 'The Reckoning' }] });
  });

  it('blocks a scene that uses one, and only points out an ordinary word', () => {
    const room = story();
    const draft = room.call(wendy, 'submit_draft', { scene: 's1', text: 'Elara met Wilfred Stone.' });
    expect(draft.checks.findings.filter((one: any) => one.rule === 'NAME-01')).toMatchObject([{ severity: 'block', outcome: 'fail' }, { severity: 'warning', outcome: 'unknown' }]);
    expect(() => room.call(author, 'commit_change', { scene: 's1', revision: draft.revision })).toThrow();
  });

  it('frees what the author asks for, and nothing else', () => {
    const room = story({ names: ['Elara Voss'] });
    room.call(wendy, 'put_records', { records: [person('Elara Voss')] });
    expect(() => room.call(wendy, 'put_records', { records: [person('Lyra Voss')] })).toThrow('Lyra');
    const names = (text: string) => room.call(wendy, 'submit_draft', { scene: 's1', text }).checks.findings.filter((one: any) => one.rule === 'NAME-01').map((one: any) => one.key);
    expect(names('Elara Voss sat. Elara stood.')).toEqual([]);
    expect(names('Elara Voss sat by Kael.')).toEqual(['NAME-01:s1:name.kael']);
    expect(room.call(wendy, 'get_context', { scene: 's1' }).sections.find((one: any) => one.id === 'names').text).toContain('Elara Voss');
    expect(() => room.call(wendy, 'put_records', { records: [{ type: 'project', vision: { names: ['Lyra'] } }] })).toThrow(/author/);
    // Other parts of the vision leave the names alone, and an empty list takes them back.
    room.call(author, 'put_records', { records: [{ type: 'project', vision: { tone: ['dry'] } }] });
    expect(names('Elara Voss sat down.')).toEqual([]);
    room.call(author, 'put_records', { records: [{ type: 'project', vision: { names: [] } }] });
    expect(names('Elara Voss sat.')).toEqual(['NAME-01:s1:name.elara_voss']);
    expect(checks(room)).toMatchObject([{ target: 'elara-voss', severity: 'block' }]);
  });

  it('frees what the author named or wrote, and not what the author only corrected', () => {
    const room = story();
    room.call(author, 'put_records', { records: [person('Silas')] });
    room.call(author, 'import_text', { scene: 's1', text: 'Silas waved at Mira.' });
    expect(checks(room)).toEqual([]);
    const draft = room.call(wendy, 'submit_draft', { scene: 's2', text: 'Mira saw Kael .' });
    const mended = room.call(author, 'submit_draft', { scene: 's2', base: draft.revision, text: 'Mira saw Kael.' });
    expect(mended.checks.findings.filter((one: any) => one.rule === 'NAME-01').map((one: any) => one.key)).toEqual(['NAME-01:s2:name.kael']);
  });

  it('answers whether a name is free, and gives the list', () => {
    const room = story({ names: ['Lyra'] });
    expect(room.call(wendy, 'check_names', { names: ['Lyra', 'Marcus Chen', 'Bettina Quigg', 'Oakhaven'], kind: 'people' }).names.map((one: any) => one.free)).toEqual([true, false, true, false]);
    const list = room.call(wendy, 'check_names', { kind: 'places', limit: 5 });
    expect(list.banned).toHaveLength(5);
    expect(list.next_cursor).toBeTruthy();
  });
});
