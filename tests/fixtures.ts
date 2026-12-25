import type { Room } from '../src/api/room.js';
import type { ActorRef } from '../src/core/journal.js';

/** The scene from the start of the specification: Scene 14, "The letter". All of it is made up for tests. */
export const P1 = '\u201cNoah would have told me.\u201d';
export const P2 = 'Cal slid the envelope across the kitchen table. I slipped it into my coat, careful of the blue wax.';
export const REWRITE = 'Cal called from the station. The envelope was gone.';

export function letterPlan(room: Room, author: ActorRef): void {
  room.call(author, 'put_records', {
    records: [
      { type: 'project', title: 'The Blue Seal', brief: 'A test fixture.', protected: ['Jamie ends the book with the letter unread by anyone else.'] },
      { type: 'book', id: 'book1', title: 'Book one' },
      { type: 'chapter', id: 'ch3', title: 'Three', book: 'book1' },
      { type: 'object', id: 'char-cal', kind: 'person', name: 'Cal' },
      { type: 'object', id: 'char-noah', kind: 'person', name: 'Noah' },
      { type: 'object', id: 'jamie', kind: 'person', name: 'Jamie' },
      { type: 'object', id: 'kitchen', kind: 'place', name: 'The kitchen' },
      { type: 'object', id: 'station', kind: 'place', name: 'The station' },
      { type: 'object', id: 'letter', kind: 'item', name: 'The letter', scanName: false, aliases: ['letter'] },
      { type: 'object', id: 'seal-clue', kind: 'clue', name: 'The blue seal', scanName: false },
      { type: 'object', id: 'seal-maker', kind: 'secret', name: 'Who made the seal', scanName: false },
      { type: 'scene', id: 's13', title: 'Before', chapter: 'ch3', order: 13, pov: 'jamie' },
      { type: 'scene', id: 's14', title: 'The letter', chapter: 'ch3', order: 14, pov: 'jamie', location: 'kitchen', frames: [{ id: 'kitchen-now', mode: 'present', location: 'kitchen' }, { id: 'memory', mode: 'memory' }] },
      { type: 'scene', id: 's15', title: 'After', chapter: 'ch3', order: 15, pov: 'jamie' },
      { type: 'fact', id: 'cal-has-letter', subject: 'letter', predicate: 'holder', object: 'char-cal', from: 's13', status: 'accepted' },
      { type: 'event', id: 'ev-handoff', title: 'Cal hands Jamie the letter', participants: [{ id: 'char-cal', role: 'giver' }, { id: 'jamie', role: 'receiver' }], scene: 's14', effects: [{ kind: 'transfer', item: 'letter', from: 'char-cal', to: 'jamie' }], status: 'planned' },
      {
        type: 'contract', scene: 's14', requirements: [
          { id: 'a', target: 'char-cal', predicate: 'name_count', min: 1, scope: 'scene', evidence: 'unambiguous_alias', severity: 'warning' },
          { id: 'b', target: 'char-cal', predicate: 'physically_present', scope: 'kitchen-now', evidence: 'reviewed_participation', severity: 'block' },
          { id: 'c', target: 'char-noah', predicate: 'physically_absent', scope: 'kitchen-now', evidence: 'verified_location_or_complete_cast', severity: 'block' },
          { id: 'd', target: 'letter', predicate: 'holder_at_exit', equals: 'jamie', evidence: 'accepted_state', severity: 'block' },
          { id: 'e', target: 'seal-clue', predicate: 'sets_up', severity: 'block' },
          { id: 'f', target: 'seal-maker', predicate: 'reader_not_told', severity: 'block' },
        ], editorial: ['Make Cal\u2019s silence hurt.'],
      },
    ],
  });
}

/** The scene written, published and annotated as in the specification's table. Returns the ids of the links by what they are. */
export function letterScene(room: Room, author: ActorRef): Record<string, string> {
  letterPlan(room, author);
  const draft = room.call(author, 'submit_draft', {
    scene: 's14', blocks: [{ text: P1, frame: 'kitchen-now' }, { text: P2, frame: 'kitchen-now' }],
    links: [
      { target: 'char-cal', relation: 'acts', block: 'p2', quote: 'Cal slid the envelope across the kitchen table' },
      { target: 'ev-handoff', relation: 'transfers', ranges: [{ block: 'p2', quote: 'slid the envelope across' }, { block: 'p2', quote: 'I slipped it into my coat' }] },
      { target: 'letter', relation: 'referred_to', block: 'p2', quote: 'envelope' },
      { target: 'letter', relation: 'referred_to', block: 'p2', quote: 'it', before: 'I slipped' },
      { target: 'seal-clue', relation: 'sets_up', block: 'p2', quote: 'blue wax' },
    ],
  });
  if (draft.unresolved.length) throw new Error(JSON.stringify(draft.unresolved));
  const [acts, transfer, envelope, it, wax] = draft.links.map((link: { id: string }) => link.id);
  return { revision: draft.revision, acts, transfer, envelope, it, wax };
}
