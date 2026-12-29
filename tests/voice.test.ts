import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { actor, cleanUp, tempDir } from './helpers.js';

/** Everybody sounds like themselves: whoever tells the story, and whoever speaks in it. */

afterEach(cleanUp);
const author = actor('Ann');
const wendy = actor('Wendy', ['writer']);
const rex = actor('Rex', ['reviewer']);
const put = (room: Room, ...records: Array<Record<string, unknown>>) => room.call(author, 'put_records', { records });
const write = (room: Room, scene: string, text: string) => room.call(author, 'import_text', { scene, text });
const found = (room: Room, rule: string, change?: string) => room.call(author, 'validate', { rules: [rule], ...(change ? { change } : {}) }).findings as any[];

function story(scenes = 5): Room {
  const room = openRoom(tempDir());
  put(room, { type: 'project', title: 'T' }, { type: 'object', id: 'cal', kind: 'person', name: 'Cal' }, { type: 'object', id: 'odile', kind: 'person', name: 'Odile' }, { type: 'object', id: 'rollo', kind: 'person', name: 'Rollo' }, ...Array.from({ length: scenes }, (_, at) => ({ type: 'scene', id: `s${at + 1}`, pov: 'cal' })));
  return room;
}
const easy = "I didn't like the look of it, and I'd have said so if they'd asked me. ".repeat(30);
const stiff = 'I did not like the look of it. I said nothing. They had not asked me. The step was white. '.repeat(24);

describe('the narration', () => {
  it('is one voice, and a scene in another hand stands out', () => {
    const room = story();
    for (const at of [1, 2, 3, 4]) write(room, `s${at}`, easy);
    write(room, 's5', stiff);
    const drifts = found(room, 'VOICE-02');
    expect(drifts.every((one) => one.scene === 's5' && one.severity === 'warning' && one.outcome === 'unknown')).toBe(true);
    expect(drifts.map((one) => one.key.split('.').pop()).sort()).toEqual(['contractions', 'sentence']);
    expect(drifts[0].message).toContain('another hand');
    // It may be meant.
    put(room, { id: 's5', apart: 'A letter from her aunt.' });
    expect(found(room, 'VOICE-02')).toEqual([]);
    expect(room.call(wendy, 'get_context', { scene: 's5' }).sections.find((one: any) => one.id === 'voice').text).toContain('A letter from her aunt.');
  });

  it('counts only what is narrated, says nothing of a few lines or a few scenes, and goes by the author\'s sample', () => {
    const room = story();
    for (const at of [1, 2, 3, 4]) write(room, `s${at}`, `${easy}\n\n"I will not. I shall not. I do not. You are not."`);
    write(room, 's5', 'I did not care.');
    expect(found(room, 'VOICE-02')).toEqual([]);
    const few = story(3);
    write(few, 's1', easy); write(few, 's2', easy); write(few, 's3', stiff);
    expect(found(few, 'VOICE-02')).toEqual([]);
    put(few, { type: 'project', voice: { sample: ['s3'] } });
    expect([...new Set(found(few, 'VOICE-02').map((one) => one.scene))]).toEqual(['s1', 's2']);
  });
});

describe('the characters', () => {
  it('keep to their sheets: words they never use, phrases that are somebody else\'s, contractions, length', () => {
    const room = story(1);
    put(room, { id: 'odile', voice: { manner: 'Exact.', never: ['okay', 'pet'], contractions: 'never', words: { min: 6 } }, status: 'accepted' }, { id: 'rollo', voice: { own: ['my liege'] } });
    write(room, 's1', '"Okay, then," said Odile.\n\n"I\u2019ll see, my liege," said Odile.\n\n"My liege," said Rollo. "Okay."\n\n"The carpet is new," said Odile.');
    const slips = () => found(room, 'VOICE-01').map((one) => [one.target, one.key.split('.').pop(), one.outcome]).sort();
    // Nobody has confirmed who speaks, so it is a question.
    expect(slips()).toEqual([['odile', 'i_ll', 'unknown'], ['odile', 'my_liege', 'unknown'], ['odile', 'okay', 'unknown']]);
    room.call(author, 'add_links', { scene: 's1', links: [{ target: 'odile', relation: 'speaks', quote: 'Okay, then,' }] });
    expect(found(room, 'VOICE-01').find((one) => one.key.endsWith('okay'))).toMatchObject({ outcome: 'fail', severity: 'block' });
    put(room, { type: 'exception', kind: 'voice', scene: 's1', block: 'p1', text: 'okay', reason: 'She is quoting Rollo.' });
    expect(slips().map((one) => one[1])).toEqual(['i_ll', 'my_liege']);
    expect(room.call(author, 'get_records', { ids: ['odile'] }).records[0].data.voice).toMatchObject({ manner: 'Exact.', never: ['okay', 'pet'] });
    expect(() => put(room, { id: 'rollo', voice: { contractions: 'loud' } })).toThrow('contractions');
  });

  it('can be told apart by ear, and the test gives nothing away', () => {
    const room = story(1);
    const lines = (name: string, text: string) => Array.from({ length: 4 }, (_, at) => `"${text} ${'one two three four'.split(' ')[at]} times over," said ${name}.`).join('\n\n');
    write(room, 's1', `${lines('Odile', 'It is minuted and carried and signed')}\n\n${lines('Rollo', 'That is huge and I mean it')}`);
    const test = room.call(rex, 'get_voice', { blind: true, seed: 'a' });
    expect(test.lines).toHaveLength(8);
    expect(test.lines.map((one: any) => Object.keys(one).sort())).toEqual(test.lines.map(() => ['choices', 'line', 'text']));
    expect(test.lines.every((one: any) => one.choices.join() === 'odile,rollo' && !/odile|rollo/i.test(one.text))).toBe(true);
    expect(test.speakers.map((one: any) => one.id)).toEqual(['odile', 'rollo']);
    // Rex takes everything for Odile.
    const answer = room.call(rex, 'get_voice', { seed: 'a', answers: test.lines.map((one: any) => ({ line: one.line, speaker: 'odile' })) });
    expect(answer).toMatchObject({ right: 4, of: 8, too_close: [{ speaker: 'rollo', right: 0, of: 4 }] });
    expect(found(room, 'VOICE-03')).toMatchObject([{ target: 'rollo', outcome: 'fail', severity: 'warning' }]);
    room.call(rex, 'get_voice', { seed: 'a', answers: test.lines.map((one: any) => ({ line: one.line, speaker: one.text.startsWith('It is') ? 'odile' : 'rollo' })) });
    expect(found(room, 'VOICE-03')).toEqual([]);
    expect(room.call(author, 'get_voice', {}).last_test).toMatchObject({ right: 8, of: 8 });
    // Rewriting what was misheard does not make the listener right.
    write(room, 's1', `${lines('Odile', 'It is minuted and carried and signed')}\n\n${lines('Rollo', 'That is enormous and I mean it')}`);
    expect(room.call(author, 'get_voice', {}).last_test).toMatchObject({ right: 8, of: 8, changed_since: 4 });
    write(room, 's1', `${lines('Odile', 'It is minuted and carried and signed')}\n\n${lines('Rollo', 'That is huge and I mean it')}`);
    // A line is scored by what it is, whatever else is drawn by then; and one that is gone is named, not dropped.
    expect(room.call(rex, 'get_voice', { answers: [{ line: test.lines[0].line, speaker: test.lines[0].text.startsWith('It is') ? 'odile' : 'rollo' }, { line: 'lgone', speaker: 'odile' }] })).toMatchObject({ right: 1, of: 1, not_scored: ['lgone'] });
  });

  it('need a sheet once they speak often, and a second reader who has heard them', () => {
    const room = story(1);
    const text = Array.from({ length: 11 }, (_, at) => `"Line number ${at} is mine," said Rollo.`).join('\n\n');
    const { revision } = room.call(wendy, 'submit_draft', { scene: 's1', text, continuity: [{ does: 'sets', subject: 'rollo', about: 'lines', value: 'eleven', quote: 'said Rollo' }] });
    const { change } = room.call(author, 'propose_change', { scene: 's1', revision });
    expect(found(room, 'VOICE-01', change)).toMatchObject([{ target: 'rollo', message: expect.stringContaining('11 lines and no voice') }]);
    expect(found(room, 'VOICE-03', change)).toMatchObject([{ scene: 's1', blocks: true }]);
    expect(() => room.call(actor('Wendy', ['writer', 'reviewer']), 'sign_review', { scene: 's1', revision, kind: 'voice_review' })).toThrow('someone else');
    room.call(rex, 'sign_review', { scene: 's1', revision, kind: 'voice_review' });
    expect(found(room, 'VOICE-03', change)).toEqual([]);
  });
});
