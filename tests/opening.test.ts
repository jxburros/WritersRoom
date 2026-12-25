import { afterEach, describe, expect, it } from 'vitest';
import { openRoom } from '../src/api/index.js';
import { actor, cleanUp, tempDir } from './helpers.js';
import { letterScene, P1, REWRITE } from './fixtures.js';

afterEach(cleanUp);
const ann = actor('Ann');
const byItem = (room: ReturnType<typeof openRoom>, scene = 's14') => Object.fromEntries(room.call(ann, 'validate', { scenes: [scene], include_passing: true }).findings.filter((finding: any) => finding.item).map((finding: any) => [finding.item, finding]));

describe('the first working experience', () => {
  it('gives the table of the specification for Scene 14, without a model', () => {
    const room = openRoom(tempDir());
    const ids = letterScene(room, ann);
    // Not published yet: the checks ran on the draft, and the scene has no text of its own.
    expect(room.call(ann, 'read_scene', { scene: 's14' }).blocks).toEqual([]);
    room.engine.write(ann, [{ op: 'patch', id: 's14', set: { revision: ids.revision } }]);
    const found = byItem(room);
    expect(found.a).toMatchObject({ outcome: 'pass', basis: 'text', rule: 'TXT-01' });
    expect(found.a.evidence[0]).toMatchObject({ block: 'p2', quote: 'Cal' });
    expect(found.b).toMatchObject({ outcome: 'pass', basis: 'structured', rule: 'CAST-01' });
    expect(found.c).toMatchObject({ outcome: 'unknown', rule: 'CAST-01' });
    expect(found.c.message).toContain('a name is not a presence');
    expect(found.d).toMatchObject({ outcome: 'pass', rule: 'ITEM-01', observed: 'jamie' });
    expect(found.e).toMatchObject({ outcome: 'pass' });
    expect(found.f).toMatchObject({ outcome: 'unknown', rule: 'READ-01' });
    expect(found.e1).toMatchObject({ outcome: 'unknown', basis: 'editorial', severity: 'info' });

    // The transfer opens both its evidence and the possession before it.
    const state = room.call(ann, 'get_state', { object: 'letter', at: 's14:exit' });
    expect(state.holder).toMatchObject({ id: 'jamie', certainty: 'known' });
    expect(state.holder.evidence.map((one: any) => one.value)).toEqual(['jamie', 'char-cal']);
    expect(room.call(ann, 'get_state', { object: 'letter', at: 's14:entry' }).holder.id).toBe('char-cal');

    // From the plan to the words and from the words to the plan: the same link.
    const passages = room.call(ann, 'find_passages', { target: 'seal-clue' }).passages;
    expect(passages).toHaveLength(1);
    expect(passages[0]).toMatchObject({ id: ids.wax, relation: 'sets_up', path: 'direct', revision: ids.revision });
    const inspected = room.call(ann, 'inspect_passage', { scene: 's14', block: 'p2', quote: 'blue wax' });
    expect(inspected.links.map((link: any) => link.id)).toContain(ids.wax);
    expect(inspected.links.find((link: any) => link.id === ids.wax).revision).toBe(passages[0].revision);
    // The item is reached through the event, and that is said.
    const letter = room.call(ann, 'find_passages', { target: 'letter' }).passages;
    expect(letter.filter((one: any) => one.path === 'indirect').map((one: any) => one.id)).toEqual([ids.transfer]);
    expect(letter.filter((one: any) => one.path === 'direct')).toHaveLength(2);

    // A reviewer who signs the cast settles Noah.
    room.call(ann, 'sign_review', { scene: 's14', kind: 'complete_cast', frame: 'kitchen-now', present: ['char-cal', 'jamie'] });
    expect(byItem(room).c).toMatchObject({ outcome: 'pass' });
  });

  it('follows the revision test: the name stays, presence, transfer and clue go, and only what depended on them is flagged', () => {
    const room = openRoom(tempDir());
    const ids = letterScene(room, ann);
    room.engine.write(ann, [{ op: 'patch', id: 's14', set: { revision: ids.revision } }]);
    room.call(ann, 'import_text', { scene: 's15', text: 'I opened the letter on the train.' });
    room.call(ann, 'add_links', { scene: 's15', links: [{ target: 'letter', relation: 'uses', who: 'jamie', quote: 'opened the letter' }] });
    room.call(ann, 'import_text', { scene: 's13', text: 'Rain all morning. Nobody came.' });
    const open = (scene: string) => room.call(ann, 'validate', { scenes: [scene] }).findings;
    expect(open('s15')).toEqual([]);
    expect(open('s13')).toEqual([]);

    const result = room.call(ann, 'import_text', { scene: 's14', text: `${P1}\n\n${REWRITE}` });
    expect(result.connections).toMatchObject({ kept: 0 });
    const found = byItem(room);
    expect(found.a).toMatchObject({ outcome: 'pass' });
    expect(found.b).toMatchObject({ outcome: 'unknown' });
    expect(found.d).toMatchObject({ outcome: 'unknown' });
    expect(found.e).toMatchObject({ outcome: 'unknown' });
    expect(found.e.message).toContain('no longer');
    // Paragraph 1 was not touched, and kept its id.
    expect(room.call(ann, 'read_scene', { scene: 's14' }).blocks.map((block: any) => block.id)).toEqual(['p1', 'p2']);

    // Confirming the call as remote fails the physical requirement.
    room.call(ann, 'add_links', { scene: 's14', links: [{ target: 'char-cal', relation: 'speaks', channel: 'phone', only: true, quote: 'Cal called from the station' }] });
    expect(byItem(room).b).toMatchObject({ outcome: 'fail', observed: 'remote' });

    // The later scene where Jamie opens the letter needs review. The unrelated one stays ready.
    const later = open('s15');
    expect(later.map((finding: any) => finding.rule)).toEqual(['ITEM-01']);
    expect(later[0]).toMatchObject({ outcome: 'unknown' });
    expect(open('s13')).toEqual([]);
  });
});
