import { normalizeEntries } from '../core/continuity.js';
import type { Op } from '../core/journal.js';
import { alignBlocks, paragraphs, type Incoming, type RevisionData } from '../core/manuscript.js';
import type { Model } from '../core/model.js';
import { gate, validate } from '../core/rules.js';
import { scriptParagraphs } from '../core/script.js';
import { formatOf } from '../core/script.js';
import { asArray, isObject, newId, RoomError } from '../core/util.js';
import { forwardOps, fromTheBook, latestText } from './forward.js';
import { carriedLog, connectionsAcross, continuityOp, linkOps, LINK_INPUT, openFindings, summary } from './ops-text.js';
import { any, bool, list, object, str, strings, type Operation } from './room.js';

/** Changing a few words of a scene, by whoever reads it, without sending all of it again. */

/** After this many changes by agents to one paragraph, or once it has gone back and forth, a person decides. */
const ENOUGH = 6;

const said = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** What one paragraph has said, from the first time it stood to now, since a person last settled it. */
function pastOf(model: Model, scene: string, revision: string, block: string): string[] {
  const settled = Math.max(0, ...model.all('report').filter((one) => one.data.kind === 'verdict' && one.actor.kind === 'human' && argued(model, scene, block).some((note) => note.id === one.data.note)).map((one) => one.ts));
  const past: string[] = [];
  for (let at = model.revision(revision), hops = 0; at && hops < 500; at = model.revision(at.parent), hops += 1) {
    const one = at.blocks.find((other) => other.id === block);
    if (one && past[0] !== said(one.text)) past.unshift(said(one.text));
    if (!one || at.version.ts <= settled || at.version.madeBy.kind === 'human') break;
  }
  return past;
}
const argued = (model: Model, scene: string, block: string) => model.all('report').filter((one) => one.data.kind === 'note' && one.data.argument === true && one.data.scene === scene && one.data.block === block);
const waitsForAuthor = (model: Model, scene: string, block: string) => argued(model, scene, block).find((note) => !model.all('report').some((one) => one.data.kind === 'verdict' && one.data.note === note.id && one.actor.kind === 'human'));

export const mendOperations: Operation[] = [
  {
    name: 'mend',
    description: 'Changes a scene where it needs it, by whoever reads it, also one that is in the book: give only what changes. Goes on from the newest text, carries its connections and continuity log along, and puts the result forward at once in place of what waited. Every check the change touches comes back, and somebody else makes it. Without edits: the text stands as it is, read again against what changed around it.',
    input: object({
      scene: str('The scene.'), revision: str('The text you read. If it is not the newest any more, you are told.'),
      edits: list(object({ block: str('The paragraph to change.'), text: str('What it says now, in full. A blank line makes two of it.'), quote: str('Or only these words of it.'), with: str('And what they become.'), delete: bool('Or take the paragraph out.'), after: str('Or a new paragraph, in text, after this one; "" puts it first.') }), 'The changes.'),
      reason: str('What was wrong, and what this does for the reader.'), check: str('The review block, finding or note it came out of.'),
      continuity: list(any('An entry.'), 'Entries of the log that are new or different now. The others are carried.'), leave_out: list(object({ subject: str(''), about: str('') }, ['subject', 'about']), 'Entries of the log that are not so any more.'), asides: strings('Words set aside, as in submit_draft.'), links: list(LINK_INPUT, 'Connections that are new.'),
    }, ['scene', 'reason']),
    writes: true,
    run: (ctx, input) => {
      const { model } = ctx;
      const scene = ctx.need(input.scene, 'scene');
      const reason = String(input.reason ?? '').trim();
      if (!reason) throw new RoomError('invalid', 'Say what was wrong, and what this does for the reader.');
      const latest = latestText(model, scene.id);
      if (!latest) throw new RoomError('invalid', `${scene.id} has no text yet. Draft it with submit_draft.`);
      if (input.revision && input.revision !== latest.revision) throw new RoomError('stale_input', `The newest text of ${scene.id} is ${latest.revision}. Read that one, and mend it.`, { newest: latest.revision, yours: input.revision });
      if (!fromTheBook(model, scene.id, latest.revision)) throw new RoomError('conflict', `The draft of ${scene.id} that waits was written from a text that is not the one in the book any more. Look at both with compare_revisions, and send one text with submit_draft and base: the published revision.`, { newest: latest.revision, published: scene.data.revision });
      const parent = model.revision(latest.revision)!;
      const edits = asArray(input.edits).filter(isObject);
      const agent = ctx.actor.kind === 'agent';

      const script = formatOf(model, scene.id) === 'script';
      const split = (text: unknown): Incoming[] => (script ? scriptParagraphs : paragraphs)(String(text ?? ''));
      let now: Incoming[] = parent.blocks.map((block) => ({ id: block.id, text: block.text, ...(block.frame ? { frame: block.frame } : {}) }));
      const touched = new Set<string>();
      for (const edit of edits) {
        if (typeof edit.after === 'string') {
          const at = edit.after === '' ? 0 : now.findIndex((block) => block.id === edit.after) + 1;
          if (edit.after !== '' && at === 0) throw new RoomError('invalid_anchor', `${scene.id} has no paragraph ${edit.after}.`);
          const fresh = split(edit.text);
          if (!fresh.length) throw new RoomError('invalid', 'A new paragraph needs text.');
          const frame = now[Math.max(0, at - 1)]?.frame;
          now.splice(at, 0, ...fresh.map((one) => ({ ...one, ...(frame ? { frame } : {}) })));
          continue;
        }
        const quote = typeof edit.quote === 'string' ? edit.quote : undefined;
        const holding = edit.block ? now.filter((block) => block.id === edit.block) : quote ? now.filter((block) => block.id && block.text.includes(quote)) : [];
        if (holding.length !== 1) throw new RoomError('invalid_anchor', edit.block ? `${scene.id} has no paragraph ${String(edit.block).slice(0, 40)}.` : `Name the paragraph with block${quote ? `: "${quote.slice(0, 80)}" stands in ${holding.length}` : ''}.`);
        const block = holding[0]!;
        const at = now.indexOf(block);
        touched.add(block.id!);
        if (edit.delete === true) { now.splice(at, 1); continue; }
        let text: string;
        if (quote !== undefined) {
          if (!quote || block.text.split(quote).length !== 2) throw new RoomError('invalid_anchor', `"${quote.slice(0, 120)}" does not stand exactly once in ${block.id}.`);
          if (typeof edit.with !== 'string') throw new RoomError('invalid', 'Say with what those words are replaced: with.');
          text = block.text.replace(quote, () => edit.with);
        } else if (typeof edit.text === 'string') text = edit.text;
        else throw new RoomError('invalid', 'An edit gives text, quote and with, delete, or after and text.');
        const parts = split(text);
        if (!parts.length) { now.splice(at, 1); continue; }
        now.splice(at, 1, ...parts.map((part, index) => ({ ...(index === 0 ? { id: block.id! } : {}), text: part.text, ...(block.frame ? { frame: block.frame } : {}) })));
      }
      if (!now.length) throw new RoomError('invalid', 'That would leave the scene without text.');
      const aligned = alignBlocks(parent.blocks, now, parent.next);
      const print = (blocks: Array<{ id: string; text: string; frame?: string }>) => JSON.stringify(blocks.map((block) => [block.id, block.text, block.frame ?? null]));
      const changed = print(aligned.blocks) !== print(parent.blocks);
      if (edits.length && !changed) throw new RoomError('invalid', 'These edits change nothing.');
      if (!changed && latest.out && !asArray(input.continuity).length && !asArray(input.leave_out).length) throw new RoomError('invalid', 'That text is in the book as it is. If it holds, sign the check; if it does not, give edits.');

      // Two agents who each put a paragraph back as they want it would go on for ever.
      if (agent) for (const id of touched) {
        const waits = waitsForAuthor(model, scene.id, id);
        if (waits) throw new RoomError('missing_authority', `${id} of ${scene.id} has been changed back and forth, and waits for the author (${waits.id}). Leave it as it is and go on with something else.`, { note: waits.id, waits_for: 'author' });
        const past = pastOf(model, scene.id, parent.id, id);
        const next = said(aligned.blocks.find((block) => block.id === id)?.text ?? '');
        const returned = past.length > new Set(past).size;
        if (!(returned && past.includes(next)) && past.length <= ENOUGH) continue;
        const note = newId('report');
        const quote = parent.blocks.find((block) => block.id === id)!.text;
        const written = ctx.write([{ op: 'create', type: 'report', id: note, data: { kind: 'note', grade: 'author', argument: true, scene: scene.id, revision: parent.id, block: id, quote, text: `This paragraph has been changed ${past.length - 1} times and nobody agrees on it. Another was wanted: "${next.slice(0, 600)}" Reason: ${reason.slice(0, 600)} Which one stands?` } }]);
        return { ok: false, waits_for: 'author', note, tx: written.tx, snapshot: written.snapshot, message: `${id} has been changed back and forth. Nothing was changed: the author decides, and it stays as it is until then. Go on with something else.` };
      }

      const revision = changed ? newId('rev') : parent.id;
      const ops: Op[] = [];
      if (changed) ops.push({ op: 'create', type: 'revision', id: revision, data: { scene: scene.id, parent: parent.id, number: parent.number + 1, blocks: aligned.blocks, next: aligned.next, origin: 'draft', note: reason.slice(0, 2000) } satisfies RevisionData });
      let continuity: Record<string, unknown> | undefined;
      const carried = carriedLog(ctx, model, scene.id, parent.id, revision, aligned.blocks);
      const fresh = asArray(input.continuity).length ? normalizeEntries(input.continuity, model) : [];
      const out = asArray(input.leave_out).filter(isObject);
      if (carried && carried.op.op === 'create' && (changed || fresh.length || out.length)) {
        const slot = (one: { subject: string; about: string; does?: string }) => `${one.subject}|${one.about}|${one.does ?? ''}`;
        const instead = new Set(fresh.map(slot));
        const gone = new Set(out.map((one) => `${one.subject}|${one.about}`));
        const entries = [...(carried.op.data.entries as typeof fresh).filter((one) => !instead.has(slot(one)) && !gone.has(`${one.subject}|${one.about}`)), ...fresh];
        const op = continuityOp(model, scene.id, revision, aligned.blocks, entries.filter((one) => !one.quote || aligned.blocks.some((block) => block.text.includes(one.quote!))), carried.op.data.nothing ?? (entries.length ? undefined : 'Nothing is left to log.'), [...asArray(carried.op.data.asides as string[]), ...asArray(input.asides)]);
        const needs = carried.needs_quote.filter((one) => !instead.has(slot(one)) && !gone.has(`${one.subject}|${one.about}`));
        // What lost its words stays in the log, and is asked about until somebody gives it others or leaves it out.
        if (op.op === 'create') ops.push({ ...op, data: { ...op.data, entries, carried: carried.op.data.carried, hands: carried.op.data.hands } });
        continuity = { carried: entries.length - needs.length - fresh.length, ...(needs.length ? { needs_quote: needs, how: 'The words of these entries are gone. mend again with continuity (new quotes) or leave_out.' } : {}) };
      } else if (fresh.length) ops.push(continuityOp(model, scene.id, revision, aligned.blocks, fresh, undefined, input.asides));
      const links = linkOps(ctx, model, scene.id, revision, aligned.blocks, asArray(input.links));
      ops.push(...links.ops);
      const forward = forwardOps(ctx, scene.id, revision, { title: `${changed ? 'Mend' : 'Read again'} ${scene.id}: ${reason}`, rationale: reason, ...(typeof input.check === 'string' && input.check ? { mends: input.check.slice(0, 200) } : {}) });
      // Only the log of a text in the book was put right: there is nothing to publish.
      const put = changed || !latest.out;
      if (put) ops.push(...forward.ops);
      const written = ctx.write(ops, { reason });
      const after = put ? ctx.after(forward.change) : ctx.model;
      const findings = validate(after, { scenes: [scene.id] });
      const { blocking, undisposed } = gate(findings);
      return {
        ok: true, tx: written.tx, snapshot: written.snapshot, revision, ...(put ? { change: forward.change, published: false } : {}), changed: aligned.blocks.filter((block) => parent.blocks.find((old) => old.id === block.id)?.text !== block.text).map((block) => block.id), ...(continuity ? { continuity } : {}),
        connections: connectionsAcross(after, scene.id, parent.id, revision), links: links.made, unresolved: links.unresolved, checks: { ...summary(findings), open: openFindings(ctx, [...blocking, ...undisposed]).map(({ key, rule, message }) => ({ key, rule, message })) },
        next: 'Somebody else checks it. Call next_task.',
      };
    },
  },
];
