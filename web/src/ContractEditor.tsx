import { useRef, useState } from 'react';
import { write } from './api';
import { itemWords, words } from './lib';
import type { ContractItem, Frame, SceneAnswer } from './types';
import { Dialog, ErrorNote, RecordPicker, useAction, usePlan } from './ui';

/** What each predicate needs besides a target, so the form asks only for that. */
const PREDICATES: Array<{ id: string; says: string; needs: Array<'target' | 'min' | 'max' | 'equals' | 'what' | 'who' | 'phrase' | 'relation' | 'channel' | 'text'> }> = [
  { id: 'name_count', says: 'is named, so many times', needs: ['target', 'min', 'max'] },
  { id: 'physically_present', says: 'is in the room', needs: ['target'] },
  { id: 'physically_absent', says: 'is not in the room', needs: ['target'] },
  { id: 'participates', says: 'takes part at all', needs: ['target', 'channel'] },
  { id: 'dialogue_turns', says: 'speaks, so many times', needs: ['target', 'min', 'max'] },
  { id: 'holder_at_entry', says: 'who holds the item on entry', needs: ['target', 'equals'] },
  { id: 'holder_at_exit', says: 'who holds the item at the end', needs: ['target', 'equals'] },
  { id: 'location_at_entry', says: 'where the person is on entry', needs: ['target', 'equals'] },
  { id: 'location_at_exit', says: 'where the person is at the end', needs: ['target', 'equals'] },
  { id: 'knows_at_entry', says: 'the person knows it on entry', needs: ['target', 'what'] },
  { id: 'knows_at_exit', says: 'the person knows it at the end', needs: ['target', 'what'] },
  { id: 'reader_told', says: 'the reader is told', needs: ['target'] },
  { id: 'reader_not_told', says: 'the reader is not told', needs: ['target'] },
  { id: 'sets_up', says: 'a passage sets it up', needs: ['target'] },
  { id: 'advances', says: 'a passage moves it on', needs: ['target'] },
  { id: 'complicates', says: 'a passage complicates it', needs: ['target'] },
  { id: 'pays_off', says: 'a passage pays it off', needs: ['target'] },
  { id: 'echoes', says: 'a passage echoes it', needs: ['target'] },
  { id: 'event_occurs', says: 'the scene shows the event', needs: ['target'] },
  { id: 'fact_established', says: 'a passage supports the fact', needs: ['target'] },
  { id: 'learns', says: 'someone learns it', needs: ['target', 'who'] },
  { id: 'suspects', says: 'someone suspects it', needs: ['target', 'who'] },
  { id: 'believes', says: 'someone believes it', needs: ['target', 'who'] },
  { id: 'conceals', says: 'someone hides it', needs: ['target', 'who'] },
  { id: 'link_exists', says: 'any reviewed connection of one relation', needs: ['target', 'relation', 'who'] },
  { id: 'phrase_count', says: 'a phrase stands, so many times', needs: ['phrase', 'min', 'max'] },
  { id: 'word_count', says: 'the length of the scene in words', needs: ['min', 'max'] },
  { id: 'editorial', says: 'an intention only a person can judge', needs: ['text'] },
];

type Editing = ContractItem & { key: number };

/** The contract of a scene, item by item. Saving makes a new revision of the contract. */
export function ContractEditor({ sceneId, contract, frames, onClose, onDone }: { sceneId: string; contract: SceneAnswer['contract']; frames: Frame[]; onClose: () => void; onDone: () => void }) {
  const plan = usePlan();
  const action = useAction();
  const next = useRef(0);
  const [items, setItems] = useState<Editing[]>(() => (contract?.items ?? []).map((item) => ({ ...item, key: (next.current += 1) })));
  const [freedoms, setFreedoms] = useState((contract?.freedoms ?? []).join('\n'));
  const set = (key: number, change: Partial<ContractItem>): void => setItems((all) => all.map((one) => (one.key === key ? { ...one, ...change } : one)));
  const add = (): void => {
    const used = new Set(items.map((item) => item.id));
    const id = 'abcdefghijklmnopqrstuvwxyz'.split('').find((letter) => !used.has(letter)) ?? `i${items.length + 1}`;
    setItems((all) => [...all, { key: (next.current += 1), id, predicate: 'physically_present', section: 'required', severity: 'block' }]);
  };
  const save = () => action.run(async () => {
    const clean = (item: Editing): Record<string, unknown> => {
      const needs = PREDICATES.find((one) => one.id === item.predicate)?.needs ?? ['target'];
      const out: Record<string, unknown> = { id: item.id, predicate: item.predicate };
      for (const field of needs) if (item[field] !== undefined && item[field] !== '') out[field] = item[field];
      for (const field of ['scope', 'severity', 'rationale', 'negate', 'evidence', 'owner', 'when'] as const) if (item[field] !== undefined && item[field] !== '' && item[field] !== false) out[field] = item[field];
      return out;
    };
    const of = (section: string): Array<Record<string, unknown>> => items.filter((item) => item.predicate !== 'editorial' && (item.section ?? 'required') === section).map(clean);
    await write('put_records', {
      reason: `Contract of ${sceneId}`,
      records: [{
        type: 'contract', ...(contract ? { id: contract.id } : {}), scene: sceneId, entry: of('entry'), requirements: of('required'), exit: of('exit'), prohibited: of('prohibited'),
        editorial: items.filter((item) => item.predicate === 'editorial' && item.text?.trim()).map((item) => ({ id: item.id, text: item.text, ...(item.severity && item.severity !== 'info' ? { severity: item.severity } : {}) })),
        freedoms: freedoms.split('\n').map((line) => line.trim()).filter(Boolean),
      }],
    });
    onDone();
  });
  return (
    <Dialog title={`Contract of ${plan.name(sceneId)}`} onClose={onClose} wide>
      <p>Each item says one thing the scene must do. It is checked against the text and its accepted connections, and comes out as pass, fail, unknown or not applicable.</p>
      <form className="form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        {items.map((item) => {
          const needs = PREDICATES.find((one) => one.id === item.predicate)?.needs ?? ['target'];
          const editorial = item.predicate === 'editorial';
          return (
            <fieldset key={item.key} className="contract-edit">
              <legend>{item.id} <span className="muted">{itemWords(item, (id) => plan.name(id))}</span></legend>
              <div className="grid">
                {editorial ? null : <label className="span-2">In plain words<input value={item.rationale ?? ''} onChange={(event) => set(item.key, { rationale: event.target.value })} placeholder="Put Cal in the room." /></label>}
                <label>What is checked
                  <select value={item.predicate} onChange={(event) => set(item.key, { predicate: event.target.value })}>
                    {PREDICATES.map((one) => <option key={one.id} value={one.id}>{words(one.id)}: {one.says}</option>)}
                  </select>
                </label>
                {needs.includes('target') ? <label>About<RecordPicker value={item.target ?? ''} onChange={(target) => set(item.key, { target })} /></label> : null}
                {needs.includes('equals') ? <label>Should be<RecordPicker value={item.equals ?? ''} onChange={(equals) => set(item.key, { equals })} types={['object']} /></label> : null}
                {needs.includes('what') ? <label>Knows what<RecordPicker value={item.what ?? ''} onChange={(what) => set(item.key, { what })} /></label> : null}
                {needs.includes('who') ? <label>Who<RecordPicker value={item.who ?? ''} onChange={(who) => set(item.key, { who })} types={['object']} reader /></label> : null}
                {needs.includes('phrase') ? <label>Phrase<input value={item.phrase ?? ''} onChange={(event) => set(item.key, { phrase: event.target.value })} /></label> : null}
                {needs.includes('relation') ? <label>Relation<input value={item.relation ?? ''} onChange={(event) => set(item.key, { relation: event.target.value })} placeholder="speaks" /></label> : null}
                {needs.includes('channel') ? <label>How<input value={item.channel ?? ''} onChange={(event) => set(item.key, { channel: event.target.value })} placeholder="phone" /></label> : null}
                {needs.includes('min') ? <label>At least<input type="number" min={0} value={item.min ?? ''} onChange={(event) => set(item.key, { min: event.target.value === '' ? undefined : Number(event.target.value) })} /></label> : null}
                {needs.includes('max') ? <label>At most<input type="number" min={0} value={item.max ?? ''} onChange={(event) => set(item.key, { max: event.target.value === '' ? undefined : Number(event.target.value) })} /></label> : null}
                {needs.includes('text') ? <label className="span-2">The intention<input value={item.text ?? ''} onChange={(event) => set(item.key, { text: event.target.value })} placeholder="Make Cal’s silence hurt." /></label> : null}
                {editorial ? null : (
                  <>
                    <label>Where
                      <select value={item.scope ?? 'scene'} onChange={(event) => set(item.key, { scope: event.target.value })}>
                        <option value="scene">the whole scene</option>
                        {frames.filter((frame) => frame.id !== 'main').map((frame) => <option key={frame.id} value={frame.id}>{frame.id} ({frame.mode})</option>)}
                      </select>
                    </label>
                    <label>When
                      <select value={item.section ?? 'required'} onChange={(event) => set(item.key, { section: event.target.value as ContractItem['section'] })}>
                        <option value="required">must happen</option><option value="entry">on entry</option><option value="exit">at the end</option><option value="prohibited">must not happen</option>
                      </select>
                    </label>
                  </>
                )}
                <label>Weight
                  <select value={item.severity ?? (editorial ? 'info' : 'block')} onChange={(event) => set(item.key, { severity: event.target.value as ContractItem['severity'] })}>
                    <option value="block">blocks approval</option><option value="warning">warning, needs a decision</option><option value="info">for information</option>
                  </select>
                </label>
              </div>
              <button type="button" className="btn quiet small" onClick={() => setItems((all) => all.filter((one) => one.key !== item.key))}>Remove item {item.id}</button>
            </fieldset>
          );
        })}
        <div className="row"><button type="button" className="btn small" onClick={add}>Add an item</button></div>
        <label>Left to the writer, one thing a line<textarea rows={2} value={freedoms} onChange={(event) => setFreedoms(event.target.value)} /></label>
        <ErrorNote error={action.error} />
        <div className="row">
          <button className="btn primary" disabled={action.busy}>Save contract</button>
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}
