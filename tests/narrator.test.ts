import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { actor, cleanUp, tempDir } from './helpers.js';

/** Who tells the story, through whom it is seen, what they can know, and what they get wrong. */

afterEach(cleanUp);
const author = actor('Ann');
const wendy = actor('Wendy', ['writer', 'planner']);
const put = (room: Room, ...records: Array<Record<string, unknown>>) => room.call(author, 'put_records', { records });
const write = (room: Room, scene: string, text: string) => room.call(author, 'import_text', { scene, text });
const found = (room: Room, rule: string) => (room.call(author, 'validate', { rules: [rule] }).findings as any[]).map((one) => [one.scene ?? null, one.key.split(':').pop().split('.')[0], one.outcome]);

function story(narrator: Record<string, unknown>, scenes = 3): Room {
  const room = openRoom(tempDir());
  put(room, { type: 'project', title: 'T' }, ...['cal', 'mira', 'noah'].map((id) => ({ type: 'object', id, kind: 'person', name: id[0]!.toUpperCase() + id.slice(1) })), { type: 'object', id: 'teller', kind: 'narrator', name: 'The teller', narrator }, { type: 'project', narrator: 'teller' }, ...Array.from({ length: scenes }, (_, at) => ({ type: 'scene', id: `s${at + 1}`, focus: 'cal' })));
  return room;
}

describe('the telling', () => {
  it('needs a teller, and a character to look through unless it looks through nobody', () => {
    const room = openRoom(tempDir());
    put(room, { type: 'project', title: 'T' }, { type: 'object', id: 'cal', kind: 'person', name: 'Cal' }, { type: 'scene', id: 's1' });
    const draft = room.call(wendy, 'submit_draft', { scene: 's1', text: 'Cal sat.' });
    const open = () => (room.call(author, 'validate', { rules: ['POV-01'], scenes: ['s1'], revision: draft.revision }).findings as any[]).map((one) => one.observed);
    expect(open()).toEqual(['who tells it']);
    put(room, { type: 'object', id: 'near', kind: 'narrator', name: 'Near', narrator: { mode: 'limited' } }, { type: 'project', narrator: 'near' });
    expect(open()).toEqual(['through whom it is seen']);
    put(room, { id: 's1', focus: 'cal' });
    expect(open()).toEqual([]);
    expect(() => put(room, { type: 'project', narrator: 'cal' })).toThrow('is a person');
    expect(() => put(room, { type: 'object', kind: 'narrator', name: 'X', narrator: { mode: 'floating' } })).toThrow('narrator.mode');
  });

  it('stays in one head and one person, and lets people say what they like', () => {
    const room = story({ mode: 'limited' });
    write(room, 's1', 'Cal knew it was late. "I know," said Mira. "I felt it."');
    expect(found(room, 'POV-02')).toEqual([]);
    write(room, 's1', 'Cal sat down. Mira never knew why he did.');
    write(room, 's2', 'Cal looked at my hands.');
    expect(found(room, 'POV-02')).toEqual([['s1', 'head', 'unknown'], ['s2', 'person', 'fail']]);
    // The next scene may be somebody else's.
    put(room, { id: 's1', focus: 'mira' });
    expect(found(room, 'POV-02')).toEqual([['s2', 'person', 'fail']]);
    const above = story({ mode: 'omniscient' });
    write(above, 's1', 'Mira knew. Noah feared it.');
    expect(found(above, 'POV-02')).toEqual([]);
    const outside = story({ mode: 'objective' });
    write(outside, 's1', 'Cal sat down. He wondered why.');
    expect(found(outside, 'POV-02')).toEqual([['s1', 'inside', 'unknown']]);
  });

  it('knows no more than its teller does, the same in every scene', () => {
    const room = story({ mode: 'omniscient' });
    put(room, { type: 'event', id: 'theft', title: 'Noah takes the ring', where: 'offstage', during: 's1', learned: 's2', knownBy: ['noah'], status: 'accepted' });
    put(room, { id: 'teller', narrator: { mode: 'omniscient', never: ['theft'] } });
    write(room, 's2', 'Noah had taken the ring. "Noah took it," said Mira.');
    const link = (quote: string) => room.call(author, 'add_links', { scene: 's2', links: [{ target: 'theft', relation: 'reports', quote }] });
    link('Noah had taken the ring');
    expect(found(room, 'POV-02')).toEqual([['s2', 'never', 'fail']]);
    // Over one shoulder, it is what that one knows. Being told aloud is another matter.
    put(room, { id: 'teller', narrator: { mode: 'limited' } });
    expect(found(room, 'POV-02')).toEqual([['s2', 'cannot_know', 'fail']]);
    put(room, { id: 's2', focus: 'noah' });
    expect(found(room, 'POV-02')).toEqual([]);
    const other = story({ mode: 'limited' });
    put(other, { type: 'event', id: 'theft', title: 'Noah takes the ring', where: 'offstage', during: 's1', learned: 's2', knownBy: ['noah'], status: 'accepted' });
    write(other, 's2', '"Noah took it," said Mira.');
    other.call(author, 'add_links', { scene: 's2', links: [{ target: 'theft', relation: 'reports', quote: '"Noah took it," said Mira.' }] });
    expect(found(other, 'POV-02')).toEqual([]);
  });

  it('gives each character the time that was planned for them', () => {
    const room = story({ mode: 'limited' }, 6);
    put(room, { type: 'project', perspectives: [{ who: 'cal', max: 0.6 }, { who: 'mira', min: 0.3, every: 3 }] }, { id: 's1', focus: 'mira' });
    for (const at of [1, 2, 3, 4]) write(room, `s${at}`, 'Ten words are in this scene and no more here.');
    expect(found(room, 'POV-03')).toEqual([]);
    write(room, 's5', 'Ten words are in this scene and no more here.');
    expect(found(room, 'POV-03').map((one) => one[1]).sort()).toEqual(['away', 'little', 'much']);
    expect(room.call(author, 'get_narrator', {}).shares).toMatchObject([{ who: 'cal', share: 0.8, scenes: 4, off: ['much'] }, { who: 'mira', share: 0.2, away: 4 }]);
    expect(room.call(wendy, 'get_context', { scene: 's6' }).sections.find((one: any) => one.id === 'narrator').text).toContain('Mira has 20% of the book so far, and is meant to have at least 30%; not seen through for 4 scenes');
    expect(() => put(room, { type: 'project', perspectives: [{ who: 'cal', min: 30 }] })).toThrow('from 0 to 1');
  });
});

describe('a teller who is not to be trusted', () => {
  it('has what they say kept beside what happened, and tells one story', () => {
    const room = story({ mode: 'first', who: 'cal', unreliable: 'cannot_know', how: 'He hears "I love you" as something else.' }, 4);
    const claim = (id: string, from: string, value: string, more = {}) => ({ type: 'fact', id, subject: 'mira', predicate: 'what she said', value, truth: 'I love you', perspective: 'cal', from, status: 'accepted', ...more });
    for (const at of [1, 2, 3]) write(room, `s${at}`, `She said that it was raining. That was day ${at}.`);
    expect(found(room, 'POV-04')).toEqual([[null, 'unproven', 'unknown']]);
    put(room, claim('c1', 's1', 'it was raining', { quote: 'it was raining', learned: 's3' }));
    expect(found(room, 'POV-04')).toEqual([['s3', 'overdue', 'unknown']]);
    put(room, { id: 'c1', learned: 'later' }, claim('c2', 's2', 'it was snowing', { quote: 'it was snowing', learned: 'later' }));
    expect(found(room, 'POV-04')).toEqual([['s2', 'against_itself', 'fail'], ['s2', 'gone', 'fail']]);
    put(room, { id: 'c2', value: 'it was raining', quote: 'it was raining' });
    expect(found(room, 'POV-04')).toEqual([]);
    // There can be a lie, and one truth.
    put(room, { type: 'fact', subject: 'mira', predicate: 'what she said', value: 'goodbye', status: 'accepted' });
    expect(found(room, 'POV-04').map((one) => one[1])).toEqual(['against_the_record', 'against_the_record']);
    expect(room.call(author, 'get_narrator', {}).claims[0]).toMatchObject({ teller_name: 'Cal', says: 'it was raining', truth: 'I love you', learned: 'later' });
    const told = room.call(wendy, 'get_context', { scene: 's4' }).sections.find((one: any) => one.id === 'narrator').text;
    expect(told).toContain('Not to be trusted (cannot know)');
    expect(told).toContain('they say of Mira, what she said: "it was raining". In truth: "I love you". The reader is not told so yet.');
  });

  it('is asked about when nobody has said that they are not to be trusted', () => {
    const room = story({ mode: 'first', who: 'cal' });
    write(room, 's1', 'I won.');
    put(room, { type: 'fact', subject: 'cal', predicate: 'the race', value: 'won', truth: 'came last', perspective: 'cal', from: 's1', quote: 'I won', status: 'accepted' });
    expect(found(room, 'POV-04')).toEqual([['s1', 'trusted', 'unknown']]);
  });
});
