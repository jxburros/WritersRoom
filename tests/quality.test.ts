import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { GENRES } from '../src/core/craft/genres.js';
import { actor, cleanUp, tempDir } from './helpers.js';

/** A quality book and not a passable one: notes that stay open, a reader panel, a stance on every trope, a voice that was chosen, and chapters that are done. */

afterEach(cleanUp);
const author = actor('Ann');
const wendy = actor('Wendy', ['writer']);
const will = actor('Will', ['writer']);
const rex = actor('Rex', ['reviewer']);
const cora = actor('Cora', ['coordinator'], 'agent');
const reader = (name: string, through: string) => actor(name, ['reader'], 'agent', { through });
const put = (room: Room, ...records: Array<Record<string, unknown>>) => room.call(author, 'put_records', { records });

function story(more: Record<string, unknown> = {}): Room {
  const room = openRoom(tempDir());
  put(room, { type: 'project', title: 'Muffins', continuity: 'off', ...more }, { type: 'book', id: 'b', title: 'B' }, { type: 'chapter', id: 'c1', book: 'b', title: 'One' }, { type: 'chapter', id: 'c2', book: 'b', title: 'Two' },
    { type: 'object', id: 'biscuit', kind: 'person', name: 'Biscuit' }, { type: 'object', id: 'mittens', kind: 'person', name: 'Mittens' }, { type: 'object', id: 'pip', kind: 'person', name: 'Pip' },
    { type: 'scene', id: 's1', chapter: 'c1' }, { type: 'scene', id: 's2', chapter: 'c1' }, { type: 'scene', id: 's3', chapter: 'c2' });
  return room;
}
const draft = (room: Room, who: any, scene: string, text: string, more = {}) => room.call(who, 'submit_draft', { scene, text, ...more });
const publish = (room: Room, scene: string, revision: string) => room.call(author, 'commit_change', { scene, revision });
const look = (room: Room) => { const waiting = room.call(rex, 'second_look', {}).waiting.filter((one: any) => !one.yours); if (waiting.length) room.call(rex, 'second_look', { records: waiting.map(({ id, print }: any) => ({ id, print })) }); };
const found = (room: Room, rule: string, more = {}) => room.call(author, 'validate', { rules: [rule], ...more }).findings as any[];
const chapter = (room: Room, id: string) => room.call(author, 'get_project', {}).chapters.find((one: any) => one.id === id);

describe('the voice of the book', () => {
  it('is chosen before the first scene goes out, at an audition, by the author', () => {
    const room = story();
    const one = draft(room, wendy, 's1', 'Biscuit wiped the bar and said nothing, which was how he said most things.').revision;
    const two = draft(room, will, 's1', 'Biscuit, bless him, wiped the bar; he had opinions about the bar.').revision;
    expect(() => publish(room, 's1', one)).toThrow('blocks approval');
    expect(found(room, 'VOICE-04', { scenes: ['s1'], revision: one })).toMatchObject([{ severity: 'block', blocks: true, message: expect.stringContaining('Audition it') }]);
    room.call(wendy, 'file_report', { kind: 'audition', text: 'Dry.', revision: one });
    room.call(will, 'file_report', { kind: 'audition', text: 'Warm.', revision: two });
    expect(room.call(author, 'get_project', {}).voice).toMatchObject({ chosen: null, audition: [{ revision: one, by: 'Wendy' }, { revision: two, by: 'Will' }] });
    // A coordinator chooses only if the author lets them, and nobody but the author changes that.
    expect(() => room.call(cora, 'put_records', { records: [{ type: 'project', voice: { chosen: two, why: 'Mine.' } }] })).toThrow('chosen by author');
    expect(() => room.call(cora, 'put_records', { records: [{ type: 'project', quality: { voice: 'warning' } }] })).toThrow('author');
    expect(() => put(room, { type: 'project', voice: { chosen: one } })).toThrow('why');
    expect(() => put(room, { type: 'project', quality: { voice: 'off' } })).toThrow('always has a voice');
    put(room, { type: 'project', voice: { chosen: one, why: 'It trusts the reader.' } });
    expect(room.call(author, 'get_project', {}).voice.chosen).toMatchObject({ kind: 'chosen', revision: one });
    expect(found(room, 'VOICE-04', { scenes: ['s1'], revision: one })).toEqual([]);
    expect(publish(room, 's1', one).ok).toBe(true);
  });

  it('can be made a warning by the author, and lets a coordinator choose when the author says so', () => {
    const room = story({ quality: { voice: 'warning', chooser: ['coordinator'] } });
    const one = draft(room, wendy, 's1', 'Biscuit wiped the bar.').revision;
    expect(found(room, 'VOICE-04', { scenes: ['s1'], revision: one })).toMatchObject([{ severity: 'warning', blocks: false }]);
    room.call(cora, 'put_records', { records: [{ type: 'project', voice: { chosen: one, why: 'Plain is right here.' } }] });
    expect(found(room, 'VOICE-04', { scenes: ['s1'], revision: one })).toEqual([]);
  });
});

describe('editorial verdicts on a draft', () => {
  it('count for the draft they name, before the scene is published', () => {
    const room = story({ voice: { sample: ['s1'] } });
    put(room, { type: 'contract', scene: 's2', editorial: ['The bar should feel like home.'] });
    const one = draft(room, wendy, 's2', 'Biscuit wiped the bar the way his father had.').revision;
    const item = () => found(room, 'EDIT-01', { scenes: ['s2'], revision: one, include_passing: true }).find((finding: any) => finding.item === 'e1');
    expect(item()).toMatchObject({ outcome: 'unknown' });
    room.call(rex, 'file_report', { kind: 'editorial', scene: 's2', revision: one, item: 'e1', verdict: 'pass', text: 'It does.' });
    expect(item()).toMatchObject({ outcome: 'pass', basis: 'editorial' });
    // A verdict on one draft does not carry to the next.
    const two = draft(room, wendy, 's2', 'Biscuit wiped the bar and left.').revision;
    expect(found(room, 'EDIT-01', { scenes: ['s2'], revision: two, include_passing: true }).find((finding: any) => finding.item === 'e1')).toMatchObject({ outcome: 'unknown' });
  });
});

describe('editorial notes', () => {
  it('a must note blocks the scene until its words are gone and somebody else agrees it is mended', () => {
    const room = story({ voice: { sample: ['s1'] } });
    const one = draft(room, wendy, 's1', 'Biscuit found the body at nine. The muffins were still warm.').revision;
    publish(room, 's1', one);
    expect(() => room.call(reader('Rae', 's1'), 'file_report', { kind: 'note', grade: 'must', text: 'x', quotes: [{ scene: 's1', quote: 'at nine' }] })).toThrow('reader reports');
    expect(() => room.call(rex, 'file_report', { kind: 'note', grade: 'must', text: 'x' })).toThrow('quotes');
    expect(() => room.call(rex, 'file_report', { kind: 'note', grade: 'maybe', text: 'x', quotes: [{ scene: 's1', quote: 'at nine' }] })).toThrow('grade');
    const note = room.call(rex, 'file_report', { kind: 'note', grade: 'must', text: 'The vet put the death at ten in ch. 1; a reader will notice.', quotes: [{ scene: 's1', quote: 'at nine' }] }).id;
    expect(found(room, 'NOTE-01')).toMatchObject([{ scene: 's1', severity: 'block', blocks: true, outcome: 'fail', evidence: [{ quote: 'at nine' }] }]);
    // Still there: the next draft cannot go out.
    const same = draft(room, wendy, 's1', 'Biscuit found the body at nine. The muffins were warm.').revision;
    expect(() => publish(room, 's1', same)).toThrow('blocks approval');
    const mended = draft(room, wendy, 's1', 'Biscuit found the body at ten. The muffins were warm.').revision;
    // Gone is not enough: somebody else reads it.
    expect(() => publish(room, 's1', mended)).toThrow('blocks approval');
    expect(() => room.call(wendy, 'file_report', { kind: 'verdict', item: note, verdict: 'fixed', text: 'Done.', revision: mended })).toThrow('somebody else');
    expect(() => room.call(rex, 'file_report', { kind: 'verdict', item: note, verdict: 'fixed', text: 'ok', revision: same })).toThrow('still in');
    room.call(rex, 'file_report', { kind: 'verdict', item: note, verdict: 'fixed', text: 'Ten now, as the vet said.', revision: mended });
    expect(publish(room, 's1', mended).ok).toBe(true);
    expect(found(room, 'NOTE-01')).toEqual([]);
  });

  it('a should note keeps the chapter from being done; declining it takes somebody else; taste is the author\'s', () => {
    const room = story({ voice: { sample: ['s1'] }, quality: { readers: { min: 0 } } });
    publish(room, 's1', draft(room, wendy, 's1', 'Mittens, the tabby who ran the bakery, came in.').revision);
    look(room);
    publish(room, 's2', draft(room, wendy, 's2', 'Mittens, the tabby who ran the bakery, sat down.').revision);
    expect(chapter(room, 'c1')).toMatchObject({ done: true });
    const note = room.call(rex, 'file_report', { kind: 'note', grade: 'should', text: 'She is introduced again; the reader met her a page ago.', quotes: [{ scene: 's2', quote: 'the tabby who ran the bakery' }] }).id;
    expect(found(room, 'NOTE-01')).toMatchObject([{ severity: 'info', blocks: false, outcome: 'fail' }]);
    expect(chapter(room, 'c1')).toMatchObject({ done: false, not_done: [expect.stringContaining('should')] });
    expect(found(room, 'DONE-01')).toMatchObject([{ scene: 's2', outcome: 'unknown', severity: 'info', message: expect.stringContaining('note') }]);
    room.call(wendy, 'file_report', { kind: 'verdict', item: note, verdict: 'decline', text: 'It is a running joke: everybody introduces her that way.' });
    expect(() => room.call(wendy, 'file_report', { kind: 'verdict', item: note, verdict: 'agree', text: 'yes' })).toThrow('somebody else');
    expect(chapter(room, 'c1').done).toBe(false);
    room.call(rex, 'file_report', { kind: 'verdict', item: note, verdict: 'agree', text: 'Fair, it lands.' });
    expect(chapter(room, 'c1').done).toBe(true);
    // Taste is listed for the author, and never stands in an agent's way.
    const taste = room.call(rex, 'file_report', { kind: 'note', grade: 'author', text: 'Too short for a chapter?', quotes: [{ scene: 's2', quote: 'sat down' }] }).id;
    expect(found(room, 'NOTE-01')).toMatchObject([{ outcome: 'unknown', severity: 'info', message: expect.stringContaining('for the author') }]);
    expect(chapter(room, 'c1').done).toBe(true);
    expect(() => room.call(wendy, 'file_report', { kind: 'verdict', item: taste, verdict: 'decline', text: 'No.' })).toThrow('author');
    room.call(author, 'file_report', { kind: 'verdict', item: taste, verdict: 'decline', text: 'Short is right.' });
    expect(found(room, 'NOTE-01')).toEqual([]);
  });
});

describe('the reader panel', () => {
  function mystery(): Room {
    const room = story({ continuity: 'everyone', quality: { readers: { early: 1 } } });
    put(room, { type: 'event', id: 'poison', title: 'The muffins are poisoned', where: 'backstory', when: 'that morning', learned: 's3', question: 'Who poisoned the muffins?', answer: ['mittens'], status: 'accepted' },
      { type: 'event', id: 'ring', title: 'The diamond is swapped', where: 'backstory', when: 'last week', learned: 's3', question: 'Who swapped the diamond?', answer: ['pip'], status: 'accepted' });
    room.call(author, 'import_text', { scene: 's1', text: 'Biscuit poured. Mittens watched the muffins too closely. The night dragged on and on and on.' });
    room.call(author, 'import_text', { scene: 's2', text: 'Biscuit asked about the ring. Nobody answered.' });
    return room;
  }

  it('is needed through a chapter before it is done, and asks readers questions without giving the answer', () => {
    const room = mystery();
    expect(chapter(room, 'c1')).toMatchObject({ done: false, not_done: ['0 of 2 readers have reported through its last scene'] });
    const rae = reader('Rae', 's2');
    const asked = room.call(rae, 'get_project', {}).questions;
    expect(asked).toEqual([{ id: expect.stringMatching(/^q/), ask: 'Who poisoned the muffins?' }, { id: expect.stringMatching(/^q/), ask: 'Who swapped the diamond?' }]);
    room.call(rae, 'file_report', { kind: 'reader', text: 'Fun.', read: [{ scene: 's1' }, { scene: 's2' }], suspicions: [{ question: asked[0].id, suspect: 'Mittens', sure: 'hunch' }] });
    expect(found(room, 'READ-02')).toMatchObject([{ key: 'READ-02:s2:panel.c1', outcome: 'unknown', message: expect.stringContaining('1 of 2 readers') }, { target: 'ring', message: expect.stringContaining('No reader suspected') }]);
    // A report in prose only is kept, and is no panel.
    room.call(reader('Ray', 's2'), 'file_report', { kind: 'reader', text: 'Nice.' });
    expect(chapter(room, 'c1').done).toBe(false);
    room.call(reader('Ray', 's2'), 'file_report', { kind: 'reader', text: 'Nice.', read: [{ scene: 's2' }], suspicions: [] });
    expect(chapter(room, 'c1')).toMatchObject({ done: true });
    // A hunch is fair play.
    expect(found(room, 'READ-02').filter((one) => one.key.includes('early'))).toEqual([]);
  });

  it('flags a reveal readers were sure of too soon, and one nobody saw coming', () => {
    const room = mystery();
    const q = room.call(reader('Rae', 's2'), 'get_project', {}).questions;
    room.call(reader('Rae', 's2'), 'file_report', { kind: 'reader', text: '.', read: [], suspicions: [{ question: q[0].id, suspect: 'Mittens the cat', sure: 'sure' }, { question: q[1].id, suspect: 'Biscuit', sure: 'likely' }] });
    room.call(reader('Ray', 's2'), 'file_report', { kind: 'reader', text: '.', read: [], suspicions: [{ question: q[0].id, suspect: 'Biscuit', sure: 'sure' }] });
    const flags = found(room, 'READ-02').filter((one) => one.severity === 'warning');
    expect(flags.map((one) => [one.scene, one.target, one.key.split(':').pop()])).toEqual([['s3', 'poison', 'early.poison'], ['s3', 'ring', 'unseen.ring']]);
    expect(flags[0].message).toContain('1 of 2 readers were sure, and right');
  });

  it('turns a stretch where most readers lost interest into a note', () => {
    const room = mystery();
    for (const name of ['Rae', 'Ray', 'Roo']) room.call(reader(name, 's2'), 'file_report', { kind: 'reader', text: '.', read: [{ scene: 's1', ...(name === 'Roo' ? {} : { lost: { quote: 'dragged on and on', note: 'Nothing happens.' } }) }], suspicions: [] });
    expect(() => room.call(reader('Rae', 's2'), 'file_report', { kind: 'reader', text: '.', read: [{ scene: 's3' }] })).toThrow('no scene');
    expect(found(room, 'NOTE-01')).toMatchObject([{ scene: 's1', key: 'NOTE-01:s1:lost', outcome: 'fail', severity: 'info', message: expect.stringContaining('2 of 3 readers lost interest') }]);
    expect(chapter(room, 'c1').not_done).toContain('most readers lost interest in s1');
    room.call(author, 'resolve_finding', { finding: 'NOTE-01:s1:lost', reason: 'The night is meant to drag; the next scene pays it off.', disposition: 'note' });
    expect(chapter(room, 'c1').done).toBe(true);
  });
});

describe('a stance on every trope', () => {
  it('blocks a drafted scene whose planned trope says nothing of what is done with it', () => {
    const room = story({ voice: { sample: ['s1'] } });
    put(room, { id: 's1', techniques: [{ technique: 'cliffhanger' }] }, { id: 'c1', techniques: [{ technique: 'only_one_bed', inverted: true, note: 'There are six beds.' }] });
    expect(found(room, 'TROPE-01')).toEqual([]);
    const one = draft(room, wendy, 's1', 'Biscuit opened the door.').revision;
    expect(found(room, 'TROPE-01', { scenes: ['s1'], revision: one })).toMatchObject([{ scene: 's1', key: 'TROPE-01:s1:scene.s1.cliffhanger', severity: 'block', blocks: true, message: expect.stringContaining('stance') }]);
    expect(() => put(room, { id: 's1', techniques: [{ technique: 'cliffhanger', stance: 'subvert' }] })).toThrow('how');
    expect(() => put(room, { id: 's1', techniques: [{ technique: 'cliffhanger', stance: 'ignore' }] })).toThrow('why');
    expect(() => put(room, { id: 's1', techniques: [{ technique: 'cliffhanger', stance: 'maybe' }] })).toThrow('stance');
    put(room, { id: 's1', techniques: [{ technique: 'cliffhanger', stance: 'lean' }] });
    expect(found(room, 'TROPE-01', { scenes: ['s1'], revision: one })).toEqual([]);
    expect(room.call(author, 'get_project', {}).project.quality).toBeUndefined();
    put(room, { type: 'project', quality: { tropes: 'off' } }, { id: 's1', techniques: [{ technique: 'cliffhanger' }] });
    expect(found(room, 'TROPE-01', { scenes: ['s1'], revision: one })).toEqual([]);
  });

  it('counts an expectation the author breaks as turned over, and lets a trope be left out on purpose', () => {
    const romance = GENRES.find((one) => one.id === 'romance')!.expects[0]!;
    const room = story({ voice: { sample: ['s1'] }, scoring: { genres: ['romance'] } });
    put(room, { type: 'project', vision: { subverts: [`romance.${romance.id}`] } }, { id: 's1', techniques: [{ technique: romance.any[0] }, { technique: 'cliffhanger', stance: 'ignore', why: 'The chapter ends on a quiet note.' }] });
    const one = draft(room, wendy, 's1', 'Biscuit met Pip.').revision;
    expect(found(room, 'TROPE-01', { scenes: ['s1'], revision: one })).toEqual([]);
    // Left out on purpose, it is not due to land.
    expect(found(room, 'PLAN-01', { scenes: ['s1'], revision: one }).map((one: any) => one.key)).toEqual([`PLAN-01:s1:technique.${romance.any[0]}`]);
  });
});

describe('the continuity log of a mended draft', () => {
  it('is carried forward: what still stands goes on, what is gone is asked for, and the signature is not carried', () => {
    const room = story({ continuity: 'agents', voice: { sample: ['s1'] } });
    const log = [{ does: 'sets', subject: 'biscuit', about: 'mood', value: 'cross', quote: 'Biscuit glared' }, { does: 'sets', subject: 'mittens', about: 'whereabouts', value: 'the bar', quote: 'Mittens sat at the bar' }];
    const one = draft(room, wendy, 's1', 'Biscuit glared. Mittens sat at the bar.', { continuity: log }).revision;
    room.call(rex, 'sign_review', { scene: 's1', revision: one, kind: 'continuity_review' });
    const two = draft(room, wendy, 's1', 'Biscuit glared. Mittens stood by the door.', { base: one });
    expect(two.continuity).toMatchObject({ carried: 1, needs_quote: [{ subject: 'mittens', quote: 'Mittens sat at the bar' }] });
    const reread = (revision: string) => found(room, 'CONT-02', { scenes: ['s1'], revision, include_passing: true }).filter((finding) => finding.key.endsWith(':reader'));
    expect(reread(two.revision)).toMatchObject([{ outcome: 'unknown', blocks: true }]);
    expect(found(room, 'CONT-01', { scenes: ['s1'], revision: two.revision })).toMatchObject([{ message: expect.stringContaining('not in the text any more') }]);
    // Only the entry that lost its words is sent again.
    room.call(wendy, 'log_continuity', { scene: 's1', revision: two.revision, merge: true, entries: [{ does: 'sets', subject: 'mittens', about: 'whereabouts', value: 'the door', quote: 'Mittens stood by the door' }] });
    expect(found(room, 'CONT-01', { scenes: ['s1'], revision: two.revision })).toEqual([]);
    expect(room.call(author, 'get_continuity', { scene: 's1', revision: two.revision }).log.entries.map((one: any) => one.value)).toEqual(['cross', 'the door']);
    // A reviewer who mends the log has a hand in it, and does not sign it.
    room.call(rex, 'log_continuity', { scene: 's1', revision: two.revision, merge: true, entries: [{ does: 'sets', subject: 'biscuit', about: 'mood', value: 'very cross', quote: 'Biscuit glared' }] });
    expect(() => room.call(rex, 'sign_review', { scene: 's1', revision: two.revision, kind: 'continuity_review' })).toThrow('had a hand');
    room.call(actor('Rita', ['reviewer']), 'sign_review', { scene: 's1', revision: two.revision, kind: 'continuity_review' });
    expect(reread(two.revision)).toMatchObject([{ outcome: 'pass' }]);
  });
});

describe('blind readers along the way', () => {
  function acts(quality: Record<string, unknown> = {}): Room {
    const room = openRoom(tempDir());
    put(room, { type: 'project', title: 'Muffins', continuity: 'everyone', quality: { voice: 'warning', ...quality } }, { type: 'book', id: 'b', title: 'B' },
      { type: 'chapter', id: 'c1', book: 'b', title: 'One', act: '1' }, { type: 'chapter', id: 'c2', book: 'b', title: 'Two', act: '1' }, { type: 'chapter', id: 'c3', book: 'b', title: 'Three', act: '2' },
      ...['s1', 's2', 's3', 's4', 's5', 's6'].map((id, i) => ({ type: 'scene', id, chapter: i < 2 ? 'c1' : i < 4 ? 'c2' : 'c3' })));
    for (const id of ['s1', 's2', 's3', 's4']) room.call(author, 'import_text', { scene: id, text: `Biscuit wiped the bar in ${id}.` });
    return room;
  }

  it('read the book at the end of every act before anything past it goes out', () => {
    const room = acts();
    expect(found(room, 'READ-03')).toMatchObject([{ scene: 's4', outcome: 'unknown', severity: 'info', message: expect.stringContaining('0 of 2 blind readers have read through the end of act 1') }]);
    const next = draft(room, wendy, 's5', 'Biscuit locked up.').revision;
    expect(found(room, 'READ-03', { scenes: ['s5'], revision: next })).toMatchObject([{ scene: 's5', severity: 'block', blocks: true, message: expect.stringContaining('past the end of act 1') }]);
    expect(() => publish(room, 's5', next)).toThrow('block approval');
    // One reader is not a panel; the second lets the book go on.
    room.call(reader('Rae', 's4'), 'file_report', { kind: 'reader', text: 'Fun.', read: [{ scene: 's1' }, { scene: 's4' }], suspicions: [] });
    expect(found(room, 'READ-03', { scenes: ['s5'], revision: next })[0]).toMatchObject({ blocks: true, message: expect.stringContaining('1 of 2') });
    room.call(reader('Ray', 's4'), 'file_report', { kind: 'reader', text: 'Nice.', read: [{ scene: 's4' }], suspicions: [] });
    expect(found(room, 'READ-03', { scenes: ['s5'], revision: next }).filter((one) => one.blocks)).toEqual([]);
  });

  it('fall at every third of the planned book when there are no acts, and can be turned off', () => {
    const room = openRoom(tempDir());
    const chapters = Array.from({ length: 9 }, (_, i) => ({ type: 'chapter', id: `k${i + 1}`, book: 'b', order: i + 1 }));
    const scenes = Array.from({ length: 18 }, (_, i) => ({ type: 'scene', id: `t${i + 1}`, chapter: `k${Math.floor(i / 2) + 1}` }));
    put(room, { type: 'project', title: 'Long', continuity: 'everyone', quality: { voice: 'warning' } }, { type: 'book', id: 'b', title: 'B' }, ...chapters, ...scenes);
    for (const id of ['t1', 't2', 't3', 't4', 't5', 't6', 't7']) room.call(author, 'import_text', { scene: id, text: `Biscuit wiped the bar in ${id}.` });
    // Eighteen planned scenes: the panel reads through t6, the end of the first third, before t7 counts.
    expect(found(room, 'READ-03').map((one) => [one.scene, one.severity])).toEqual([['t7', 'block']]);
    expect(found(room, 'READ-03')[0].message).toContain('the first third of the planned book');
    put(room, { type: 'project', quality: { voice: 'warning', readers: { every: 'off' } } });
    expect(found(room, 'READ-03')).toEqual([]);
    expect(() => put(room, { type: 'project', quality: { readers: { every: 'sometimes' } } })).toThrow('act, third or off');
  });
});

describe('a reading that no longer counts', () => {
  it('is one of a chapter rewritten since; a polish leaves it standing', () => {
    const room = story({ continuity: 'everyone', voice: { sample: ['s1'] } });
    const text = 'Biscuit wiped the bar and listened to the rain on the window, counting the drops the way his father had taught him on slow nights.';
    room.call(author, 'import_text', { scene: 's1', text });
    room.call(author, 'import_text', { scene: 's2', text: 'Mittens came in from the rain and shook herself dry by the door.' });
    for (const name of ['Rae', 'Ray']) room.call(reader(name, 's2'), 'file_report', { kind: 'reader', text: 'Good.', read: [{ scene: 's1' }, { scene: 's2' }], suspicions: [] });
    expect(chapter(room, 'c1').done).toBe(true);
    room.call(author, 'import_text', { scene: 's1', text: text.replace('slow nights', 'slow, wet nights') });
    expect(chapter(room, 'c1').done).toBe(true);
    room.call(author, 'import_text', { scene: 's1', text: 'Pip ran the length of the street shouting that the mill was on fire, and nobody believed him.' });
    expect(chapter(room, 'c1')).toMatchObject({ done: false, not_done: ['0 of 2 readers have reported through its last scene'] });
    expect(found(room, 'READ-02').find((one: any) => one.key.includes('panel.c1')).message).toContain('s1 changed by more than a fifth');
    for (const name of ['Rae', 'Ray']) room.call(reader(name, 's2'), 'file_report', { kind: 'reader', text: 'Fire!', read: [{ scene: 's1' }], suspicions: [] });
    expect(chapter(room, 'c1').done).toBe(true);
  });
});
