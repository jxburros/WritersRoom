import type { Room } from './api/room.js';
import type { ActorRef } from './core/journal.js';

/**
 * The scene from the start of the specification: Scene 14, "The letter". All of
 * it is made up, as a fixture for tests and as something to look at first.
 */

export const P1 = '\u201cNoah would have told me.\u201d';
export const P2 = 'Cal slid the envelope across the kitchen table. I slipped it into my coat, careful of the blue wax.';
export const REWRITE = 'Cal called from the station. The envelope was gone.';

export function letterPlan(room: Room, author: ActorRef): void {
  room.call(author, 'put_records', {
    reason: 'The example from the specification',
    records: [
      { type: 'project', title: 'The Blue Seal', brief: 'A made-up book, used as an example.', pov: 'First person, Jamie, past tense.', protected: ['Nobody but Jamie reads the letter before the last chapter.'] },
      { type: 'book', id: 'book1', title: 'Book one' },
      { type: 'chapter', id: 'ch3', title: 'Three', book: 'book1' },
      { type: 'object', id: 'char-cal', kind: 'person', name: 'Cal', description: 'Jamie\u2019s older brother. Says less than he knows.' },
      { type: 'object', id: 'char-noah', kind: 'person', name: 'Noah', description: 'Away at the coast. Talked about more than seen.' },
      { type: 'object', id: 'jamie', kind: 'person', name: 'Jamie', description: 'The narrator.' },
      { type: 'object', id: 'kitchen', kind: 'place', name: 'The kitchen', scanName: false },
      { type: 'object', id: 'station', kind: 'place', name: 'The station', scanName: false },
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
          { id: 'a', target: 'char-cal', predicate: 'name_count', min: 1, scope: 'scene', evidence: 'unambiguous_alias', severity: 'warning', rationale: 'Name Cal.' },
          { id: 'b', target: 'char-cal', predicate: 'physically_present', scope: 'kitchen-now', evidence: 'reviewed_participation', severity: 'block', rationale: 'Put Cal in the room.' },
          { id: 'c', target: 'char-noah', predicate: 'physically_absent', scope: 'kitchen-now', evidence: 'verified_location_or_complete_cast', severity: 'block', rationale: 'Keep Noah offsite.' },
          { id: 'd', target: 'letter', predicate: 'holder_at_exit', equals: 'jamie', evidence: 'accepted_state', severity: 'block', rationale: 'Jamie receives the letter.' },
          { id: 'e', target: 'seal-clue', predicate: 'sets_up', severity: 'block', rationale: 'Plant the seal clue.' },
          { id: 'f', target: 'seal-maker', predicate: 'reader_not_told', severity: 'block', rationale: 'Conceal the maker.' },
        ], editorial: ['Make Cal\u2019s silence hurt.'],
      },
    ],
  });
}

/** The scene written and annotated as in the specification's table, as a draft. Returns the ids of the links by what they are. */
export function letterDraft(room: Room, author: ActorRef): Record<string, string> {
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

/** The example as a project to open: the scene published, with a scene on either side. */
export function demo(room: Room, author: ActorRef): void {
  const ids = letterDraft(room, author);
  room.call(author, 'import_text', { scene: 's13', text: 'Rain all morning. Nobody came to the door, and I stopped listening for it.\n\nCal\u2019s car was still in the yard at noon.' });
  // What the scene cannot show yet is waived by the author, with a reason. It stays unknown.
  const proposed = room.call(author, 'propose_change', { scene: 's14', revision: ids.revision, title: 'Publish Scene 14' });
  for (const finding of proposed.checks.blocking) room.call(author, 'resolve_finding', { finding: finding.key, change: proposed.change, reason: 'Left open in the example, to show what an unknown looks like.' });
  room.call(author, 'commit_change', { change: proposed.change });
  room.call(author, 'import_text', { scene: 's15', text: 'I opened the letter on the train, with my back to the window.' });
  room.call(author, 'add_links', { scene: 's15', links: [{ target: 'letter', relation: 'uses', who: 'jamie', quote: 'opened the letter' }] });
}
