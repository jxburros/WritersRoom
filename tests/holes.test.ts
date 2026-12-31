import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { spoken } from '../src/core/text.js';
import { actor, cleanUp, tempDir } from './helpers.js';

/** The ways round the checks that an audit found, and what the text says that nobody wrote down. */

afterEach(cleanUp);
const author = actor('Ann');
const lead = actor('Lead', ['coordinator', 'planner', 'writer', 'reviewer']);
const wendy = actor('Wendy', ['writer', 'planner']);
const rex = actor('Rex', ['reviewer', 'planner']);
const put = (room: Room, who: typeof author, ...records: Array<Record<string, unknown>>) => room.call(who, 'put_records', { records });
const found = (room: Room, rule: string, more: Record<string, unknown> = {}) => room.call(author, 'validate', { rules: [rule], limit: 500, ...more }).findings as any[];
const keys = (list: any[]) => list.map((one) => one.key.split(':').slice(1).join(':'));

function story(more: Record<string, unknown> = {}, scenes = 3): Room {
  const room = openRoom(tempDir());
  // The review board has tests of its own.
  put(room, author, { type: 'project', title: 'T', voice: { sample: ['s1'] }, ...more, policy: { reviews: 'off', ...(more.policy as object | undefined) } }, { type: 'object', id: 'cal', kind: 'person', name: 'Cal' }, { type: 'object', id: 'odile', kind: 'person', name: 'Odile' }, { type: 'object', id: 'above', kind: 'narrator', name: 'From above', narrator: { mode: 'omniscient' } }, { type: 'project', narrator: 'above' }, ...Array.from({ length: scenes }, (_, at) => ({ type: 'scene', id: `s${at + 1}` })));
  return room;
}
const entry = (does: string, subject: string, about: string, value: string, quote: string, more = {}) => ({ does, subject, about, value, quote, ...more });
const draft = (room: Room, scene: string, text: string, continuity: unknown[], more: Record<string, unknown> = {}) => {
  const { revision } = room.call(wendy, 'submit_draft', { scene, text, continuity, ...more });
  return { revision, change: room.call(wendy, 'propose_change', { scene, revision }).change as string };
};
const publish = (room: Room, scene: string, text: string, continuity: unknown[], more: Record<string, unknown> = {}) => {
  const { revision, change } = draft(room, scene, text, continuity, more);
  for (const kind of ['continuity_review', 'voice_review']) room.call(rex, 'sign_review', { scene, revision, kind });
  room.call(author, 'commit_change', { change });
};

describe('no way round', () => {
  it('publishes nothing by import for an agent, and says what it waits for', () => {
    const room = story();
    const one = room.call(lead, 'import_text', { scene: 's1', text: 'Cal sat.' });
    expect(one.waits).toContain('Nothing is published yet');
    expect(() => room.call(author, 'read_scene', { scene: 's1' }).blocks[0].text).toThrow();
    expect(found(room, 'CONT-02', { change: one.change }).some((finding) => finding.blocks)).toBe(true);
    const book = room.call(lead, 'import_text', { text: '# A\n\nCal sat.\n\n***\n\nCal stood.' });
    expect(book.scenes).toHaveLength(2);
    expect(book.change).toBeTruthy();
    expect(room.call(author, 'import_text', { scene: 's1', text: 'Cal sat.' }).change).toBeUndefined();
  });

  it('leaves the policy to a person', () => {
    const room = story({ policy: { approvals: 2 } });
    expect(() => put(room, lead, { type: 'project', policy: { approvals: 0, waiveBlocking: ['coordinator'] } })).toThrow('only a person');
    put(room, lead, { type: 'project', brief: 'Short.' });
    expect(room.call(author, 'get_project', {}).policy).toMatchObject({ approvals: 2, waiveBlocking: ['author'] });
  });

  it('misses what an agent takes out of the plan, and shows what it was', () => {
    const room = story();
    put(room, rex, { type: 'object', id: 'hat', kind: 'item', name: 'The hat' });
    put(room, author, { type: 'fact', id: 'hair', subject: 'cal', predicate: 'hair', value: 'red', from: 's1', status: 'accepted' }, { type: 'event', id: 'fall', title: 'Cal falls', scene: 's1' });
    put(room, wendy, { id: 'hair', status: 'superseded' }, { id: 'fall', delete: true });
    const waiting = room.call(rex, 'second_look', {}).waiting as any[];
    expect(waiting.map((one) => [one.id, one.gone]).sort()).toEqual([['fall', 'deleted'], ['hair', 'superseded'], ['hat', undefined]]);
    expect(waiting.find((one) => one.id === 'hair').was).toEqual({ status: 'accepted' });
    const { change } = draft(room, 's1', 'Cal sat.', [entry('sets', 'cal', 'mood', 'calm', 'Cal sat.')]);
    expect(found(room, 'SEEN-01', { change })[0].message).toContain('"Cal falls", which was deleted');
    room.call(rex, 'second_look', { records: waiting.filter((one) => one.gone).map(({ id, print }) => ({ id, print })) });
    expect(found(room, 'SEEN-01', { change }).filter((one) => one.scene)).toEqual([]);
  });

  it('does not let a new beginning break what is published after it', () => {
    const room = story();
    publish(room, 's1', 'Cal had both hands.', [entry('sets', 'cal', 'left_hand', 'whole', 'both hands')]);
    publish(room, 's2', 'Cal waved the left one.', [entry('relies_on', 'cal', 'left_hand', 'whole', 'waved the left one')]);
    const first = draft(room, 's1', 'Cal lost a hand to the saw.', [entry('sets', 'cal', 'left_hand', 'gone', 'lost a hand')]);
    for (const kind of ['continuity_review', 'voice_review']) room.call(rex, 'sign_review', { scene: 's1', revision: first.revision, kind });
    expect(() => room.call(author, 'commit_change', { change: first.change })).toThrow('This would break s2');
    // Both together stand.
    const { revision } = room.call(wendy, 'submit_draft', { scene: 's2', text: 'Cal waved the stump.', continuity: [entry('relies_on', 'cal', 'left_hand', 'gone', 'the stump')] });
    const { change } = room.call(wendy, 'propose_change', { publish: [{ scene: 's1', revision: first.revision }, { scene: 's2', revision }] });
    for (const kind of ['continuity_review', 'voice_review']) room.call(rex, 'sign_review', { scene: 's2', revision, kind, change });
    room.call(author, 'commit_change', { change });
    expect(room.call(rex, 'review_queue', {}).reread).toEqual([]);
  });

  it('asks for a signature again when what it was given for has changed', () => {
    const room = story();
    publish(room, 's1', 'Cal was tired.', [entry('sets', 'cal', 'mood', 'tired', 'Cal was tired.')]);
    publish(room, 's2', '"Fine," said Cal, and lay down.', [entry('changes', 'cal', 'mood', 'asleep', 'lay down')]);
    expect(found(room, 'CONT-02')).toEqual([]);
    put(room, author, { id: 'cal', voice: { never: ['splendid'] } });
    expect(found(room, 'VOICE-03').map((one) => one.scene)).toEqual(['s2']);
    const again = draft(room, 's1', 'Cal was cross.', [entry('sets', 'cal', 'mood', 'cross', 'Cal was cross.')]);
    for (const kind of ['continuity_review', 'voice_review']) room.call(rex, 'sign_review', { scene: 's1', revision: again.revision, kind });
    room.call(author, 'commit_change', { change: again.change });
    expect(keys(found(room, 'CONT-02'))).toEqual(['s2:reread']);
    expect(room.call(rex, 'review_queue', {}).reread.map((one: any) => one.scene)).toEqual(['s2']);
  });

  it('keeps a contract\'s forbidden people out, and names nobody who is not there', () => {
    const room = story();
    put(room, author, { type: 'contract', scene: 's1', cast: { forbidden: ['odile'] } });
    room.call(author, 'import_text', { scene: 's1', text: 'Cal thought of Odile.' });
    expect(found(room, 'CAST-01')).toEqual([]);
    room.call(author, 'import_text', { scene: 's1', text: 'Odile came in and sat down.' });
    expect(found(room, 'CAST-01')).toMatchObject([{ target: 'odile', outcome: 'fail' }]);
    expect(() => put(room, author, { type: 'contract', scene: 's2', prohibited: [{ target: 'odlie', predicate: 'physically_present' }] })).toThrow('no record with the id odlie');
  });
});

describe('evidence in a draft', () => {
  it('is judged where the new text has it, before it is published', () => {
    const room = story({ continuity: 'off' });
    put(room, author, { type: 'event', id: 'fall', title: 'Cal falls', scene: 's1', status: 'accepted' });
    room.call(author, 'import_text', { scene: 's1', text: 'Cal fell off the wall.' });
    room.call(author, 'add_links', { scene: 's1', links: [{ target: 'fall', relation: 'depicts', quote: 'Cal fell off the wall.' }] });
    const { revision } = room.call(wendy, 'submit_draft', { scene: 's1', text: 'Cal fell off the high wall.' });
    const { change } = room.call(wendy, 'propose_change', { scene: 's1', revision });
    const stale = found(room, 'LINK-01', { change }).filter((one) => one.scene === 's1');
    expect(stale).toHaveLength(1);
    room.call(rex, 'review_link', { links: [stale[0].evidence[0].link], disposition: 'accept', change });
    expect(found(room, 'LINK-01', { change }).filter((one) => one.scene === 's1')).toEqual([]);
  });
});

describe('what the text says and the log does not', () => {
  const details = (room: Room, change: string) => (room.call(author, 'get_continuity', { scene: 's1', change }).not_logged as any[]).map((one) => one.kind).sort();

  it('is found: people, strangers, colours, numbers, flesh on a brass hand, and the dead', () => {
    const room = story();
    put(room, author, { type: 'fact', subject: 'cal', predicate: 'eye colour', value: 'green', status: 'accepted' }, { type: 'fact', subject: 'odile', predicate: 'right hand', value: 'brass', status: 'accepted' }, { type: 'object', id: 'bert', kind: 'person', name: 'Bert' }, { type: 'fact', subject: 'bert', predicate: 'alive', value: 'dead since spring', status: 'accepted' });
    const text = 'Cal sat.\n\nBert came in.\n\nCaptain Harbottle followed him, and Cal\u2019s blue eyes were on them for eleven minutes.\n\nOdile held out her pink right hand.';
    const { change } = draft(room, 's1', text, [entry('sets', 'cal', 'mood', 'calm', 'Cal sat.')]);
    expect(details(room, change)).toEqual(['body', 'colour', 'dead', 'number', 'person', 'stranger']);
    expect(found(room, 'CONT-05', { change }).filter((one) => one.blocks).map((one) => one.key.split(':')[2].split('.')[0]).sort()).toEqual(['body', 'colour', 'dead']);
    // Said in passing, it is set aside, where the second reader sees it.
    const quiet = draft(room, 's2', 'Cal waited eleven minutes.', [entry('sets', 'cal', 'mood', 'bored', 'Cal waited')], { asides: ['eleven minutes'] });
    expect(found(room, 'CONT-05', { change: quiet.change })).toEqual([]);
    expect(() => room.call(wendy, 'submit_draft', { scene: 's2', text: 'Cal sat.', continuity: [entry('sets', 'cal', 'mood', 'bored', 'Cal sat')], asides: ['twelve'] })).toThrow('set aside');
  });

  it('meets in one place, whatever it was called', () => {
    const room = story();
    put(room, author, { type: 'fact', subject: 'cal', predicate: 'mother', object: 'odile', status: 'accepted' });
    publish(room, 's1', 'Cal had green eyes.', [entry('sets', 'cal', 'eyes', 'green', 'green eyes')]);
    const brown = draft(room, 's2', 'Cal had brown eyes.', [entry('sets', 'cal', 'eye colour', 'brown', 'brown eyes')]);
    expect(keys(found(room, 'CONT-01', { change: brown.change }))).toEqual(['s2:contradicts.cal.eye_colour.p1']);
    const turned = draft(room, 's2', 'Cal had brown eyes.', [entry('changes', 'cal', 'eyes', 'brown', 'brown eyes')]);
    expect(keys(found(room, 'CONT-01', { change: turned.change }))).toEqual(['s2:lasting.cal.eyes.p1']);
    const olga = draft(room, 's2', 'His mother was Hedwig.', [entry('sets', 'cal', 'mother', 'Hedwig', 'His mother was Hedwig')]);
    expect(found(room, 'CONT-01', { change: olga.change })[0].message).toContain('"Odile"');
    // Saying that there is nothing to log does not log it.
    const nothing = draft(room, 's2', 'Odile sat.', [entry('sets', 'cal', 'mood', 'x', 'Odile sat')], { nothing_to_log: 'Nothing.', links: [{ relation: 'present', target: 'odile', quote: 'Odile sat' }] });
    room.call(rex, 'review_link', { links: room.call(rex, 'review_queue', {}).items.filter((one: any) => one.kind === 'proposed').flatMap((one: any) => one.links.map((link: any) => link.id)), disposition: 'accept' });
    expect(found(room, 'CONT-03', { change: nothing.change })).toHaveLength(1);
  });

  it('knows how long the way is', () => {
    const room = story();
    put(room, author, { type: 'object', id: 'york', kind: 'place', name: 'York' }, { type: 'object', id: 'rome', kind: 'place', name: 'Rome', travel: [{ to: 'york', takes: 9 }] }, { id: 's1', location: 'york', time: { start: 0, end: 1 } }, { id: 's2', location: 'rome', time: { start: 4, end: 5 } });
    for (const scene of ['s1', 's2']) { room.call(author, 'import_text', { scene, text: 'Cal sat.' }); room.call(author, 'add_links', { scene, links: [{ target: 'cal', relation: 'present', quote: 'Cal sat' }] }); }
    expect(found(room, 'TIME-01')[0].message).toContain('The way takes 9');
    put(room, author, { id: 's2', time: { start: 12, end: 13 } });
    expect(found(room, 'TIME-01')).toEqual([]);
  });
});

describe('speech', () => {
  it('is heard between other marks, and an apostrophe is not one', () => {
    const said = (text: string) => spoken(text).map((one) => one.text);
    expect(said('\u2018I won\u2019t,\u2019 said Cal. \u2018Not today.\u2019')).toEqual(['I won\u2019t,', 'Not today.']);
    expect(said("'I won't,' said Cal.")).toEqual(["I won't,"]);
    expect(said("The boys' hats weren't Cal's, and 'twas late.")).toEqual([]);
    expect(said('\u201eIch gehe\u201c, sagte Cal. Er ging.')).toEqual(['Ich gehe']);
    expect(said('\u00bbIch gehe\u00ab, sagte Cal.')).toEqual(['Ich gehe']);
    expect(said('\u00abJe pars\u00bb, dit Cal.')).toEqual(['Je pars']);
    expect(said('\u2014 Me voy \u2014dijo Cal.')).toEqual(['Me voy ']);
    expect(said('"\u2018Tis late," said Cal.')).toEqual(['\u2018Tis late,']);
  });
});

describe('the telling', () => {
  it('keeps its tense and its "I", and one shoulder means one', () => {
    const room = story();
    put(room, author, { type: 'object', id: 'near', kind: 'narrator', name: 'Near', narrator: { mode: 'limited', tense: 'Past' } }, { type: 'project', narrator: 'near' }, ...['s1', 's2', 's3'].map((id) => ({ id, focus: 'cal' })));
    room.call(author, 'import_text', { scene: 's1', text: 'Cal sat down. He was tired.\n\nHe walks to the bar and picks up a glass and says nothing.' });
    room.call(author, 'import_text', { scene: 's2', text: 'Odile wanted to go. Cal saw it.\n\nOdile stood there. She thought it was late.' });
    expect(found(room, 'POV-02').map((one) => [one.scene, one.key.split(':')[2].split('.').slice(0, 2).join('.')])).toEqual([['s1', 'tense.p2'], ['s2', 'head.p1'], ['s2', 'head.p2']]);
  });
});

describe('craft', () => {
  it('points at words twice and a sentence that comes again, and leaves worn phrases to the ban list, which a person\u2019s own words pass', () => {
    const room = story();
    room.call(author, 'import_text', { scene: 's1', text: 'Cal put the the cup down. A shiver ran down his spine.\n\nThe lamp in the window had gone out an hour before anybody came.' });
    room.call(author, 'import_text', { scene: 's2', text: 'The lamp in the window had gone out an hour before anybody came.' });
    expect(keys(found(room, 'CRAFT-01')).map((key) => key.split('.')[0])).toEqual(['s1:twice', 's2:again']);
    expect(keys(found(room, 'BAN-01'))).toEqual([]);
    put(room, author, { type: 'exception', kind: 'refrain', scene: 's2', block: 'p1', reason: 'It is meant to come back.' });
    expect(keys(found(room, 'CRAFT-01')).map((key) => key.split('.')[0])).toEqual(['s1:twice']);
  });

  it('sees when every scene ends alike', () => {
    const room = story({}, 6);
    for (const at of [1, 2, 3, 4, 5, 6]) room.call(author, 'import_text', { scene: `s${at}`, text: `Cal walked along wall number ${at} until there was no more of it to walk along, and then turned.\n\nHe left number ${at}.` });
    expect(keys(found(room, 'CRAFT-02'))).toContain('-:short_endings');
  });

  it('wants the whole book read by somebody who did not write it, and keeps what they found', () => {
    const room = story({ continuity: 'off' }, 9);
    const long = (at: number) => Array.from({ length: 120 }, (_, n) => `Cal counted stone ${at} and ${n} while the river went by.`).join(' ');
    for (let at = 1; at <= 9; at += 1) room.call(author, 'import_text', { scene: `s${at}`, text: `${long(at)}\n\nThe key lay on sill ${at}.` });
    expect(keys(found(room, 'CRAFT-03'))).toEqual(['-:read.-']);
    const { questions } = room.call(rex, 'read_book', {});
    expect(() => room.call(rex, 'read_book', { answers: [{ question: 'shapes', answer: 'All alike.' }] })).toThrow('threads');
    const answers = questions.map((one: any) => ({ question: one.id, answer: 'Read.' }));
    room.call(rex, 'read_book', { answers, problems: [{ question: 'threads', scene: 's3', quote: 'The key lay on sill 3.', what: 'Nobody ever comes for the key.', weight: 'heavy' }] });
    expect(found(room, 'CRAFT-03')).toMatchObject([{ scene: 's3', message: expect.stringContaining('Nobody ever comes for the key') }]);
    room.call(author, 'import_text', { scene: 's3', text: `${long(3)}\n\nCal took the key.` });
    expect(found(room, 'CRAFT-03')).toEqual([]);
  });

  it('wants the book read whole again when much of what was read has been rewritten, and not for a polish', () => {
    const room = story({ continuity: 'off' }, 9);
    const long = (at: number, what = 'counted stone') => Array.from({ length: 120 }, (_, n) => `Cal ${what} ${at} and ${n} while the river went by.`).join(' ');
    for (let at = 1; at <= 9; at += 1) room.call(author, 'import_text', { scene: `s${at}`, text: long(at) });
    room.call(rex, 'read_book', { answers: room.call(rex, 'read_book', {}).questions.map((one: any) => ({ question: one.id, answer: 'Read.' })) });
    expect(found(room, 'CRAFT-03')).toEqual([]);
    // A word here and there in every scene is a polish.
    for (let at = 1; at <= 9; at += 1) room.call(author, 'import_text', { scene: `s${at}`, text: long(at).replace('river', 'brown river') });
    expect(found(room, 'CRAFT-03')).toEqual([]);
    // Eight scenes told again in other words are a new book to read.
    for (let at = 1; at <= 8; at += 1) room.call(author, 'import_text', { scene: `s${at}`, text: Array.from({ length: 200 }, (_, n) => `Odile sold apples ${at}x${n} at the gate.`).join(' ') });
    expect(found(room, 'CRAFT-03')).toMatchObject([{ message: expect.stringContaining('8 scenes are new') }]);
  });
});

describe('what a writer is told', () => {
  it('has what must happen here, the place, and whoever the scene is seen through', () => {
    const room = story();
    put(room, author, { type: 'object', id: 'inn', kind: 'place', name: 'The inn', description: 'Low beams, one window.' }, { id: 's1', focus: 'cal', location: 'inn' }, { id: 'cal', description: 'A carter.' }, { type: 'event', id: 'brawl', title: 'Cal hits the landlord', scene: 's1', status: 'accepted', leaves: [{ subject: 'cal', about: 'knuckles', value: 'split' }] });
    const section = (id: string) => room.call(wendy, 'get_context', { scene: 's1' }).sections.find((one: any) => one.id === id)?.text ?? '';
    expect(section('events')).toContain('Cal hits the landlord');
    expect(section('events')).toContain('knuckles: "split"');
    expect(section('place')).toContain('Low beams');
    expect(section('person.cal')).toContain('A carter');
  });

  it('fits a long book into the room there is, and names what it leaves out', () => {
    const room = story();
    put(room, author, ...Array.from({ length: 400 }, (_, at) => ({ type: 'fact', subject: 'cal', predicate: `habit ${at}`, value: `he always counts to ${at} before he answers anybody at all`, status: 'accepted' })), { id: 's1', focus: 'cal' });
    const context = room.call(wendy, 'get_context', { scene: 's1', budget: 6000 });
    expect(context.sections.reduce((sum: number, one: any) => sum + one.tokens, 0)).toBeLessThanOrEqual(6000);
    expect(context.sections.find((one: any) => one.id === 'continuity').text).toContain('older facts');
    expect(context.omitted.map((one: any) => one.id)).toContain('stands.cal');
  });
});
