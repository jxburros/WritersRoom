import { clearanceOf, has } from '../core/access.js';
import { BLOCK_KINDS, blockName, blockPrint, blocksAfter, blocksAround, causes, mayReview, WHOLE, QUESTIONS, reviewed, reviewsOf, signing, type Reviewed } from '../core/blocks.js';
import { continuityPrint, logOf, standsPrint } from '../core/continuity.js';
import { partsOf, printOf, waiting } from '../core/eyes.js';
import type { Op } from '../core/journal.js';
import type { Model } from '../core/model.js';
import type { Lease } from '../core/state.js';
import { asArray, compare, newId, page, plural, RoomError } from '../core/util.js';
import { int, list, object, PAGING, str, strings, type Ctx, type Operation } from './room.js';

/** The review board: what has to be read again since something changed, in blocks that anybody may take who did not cause it alone. */

/** At most this many at a time, so that the board stays open to others. */
const AT_ONCE = 5;
/** An answer has to fit, so a block is read in parts of about this many characters. */
const AT_A_TIME = 26_000;
export const scopeOf = (ctx: Ctx, key: string): string => `review:${ctx.branch}:${key}`;

/** Why somebody may not read a block that has their own work in it. */
const whyNot = (one: Reviewed): string => (causes(one).filter((by) => by.kind !== 'human').length > 1 ? 'You had a hand in what changed, and somebody is at work who had none, so they read it.' : 'No other agent had a hand in what changed, so somebody else reads it.');

function claimOn(ctx: Ctx, key: string): Lease | undefined {
  return [...ctx.engine.state.leases.values()].find((lease) => lease.released === undefined && lease.until > ctx.now && lease.scope.includes(scopeOf(ctx, key)));
}
const claimsOf = (ctx: Ctx, actor: string): Lease[] => [...ctx.engine.state.leases.values()].filter((lease) => lease.actor.id === actor && lease.released === undefined && lease.until > ctx.now && lease.scope.some((one) => one.startsWith(`review:${ctx.branch}:`)));

function present(ctx: Ctx, model: Model, one: Reviewed): Record<string, unknown> {
  const claim = claimOn(ctx, one.block.key);
  const own = !mayReview(model, one, ctx.actor);
  return {
    block: one.block.key, kind: one.block.kind, name: blockName(model, one.block), ...(one.block.about ? { about: one.block.about } : {}),
    flags: one.flags.length, pieces: one.block.pieces.size, changed_by: causes(one).map((by) => by.name), ...(one.last && one.flags.length ? { because: one.flags.slice(0, 6).map((flag) => `${flag.what} (${flag.change}${flag.by.length ? `, ${flag.by.map((by) => by.name).join(' and ')}` : ''})`) } : {}), ...(one.open && !one.near ? { far: true } : {}), ...(one.problems.length ? { problems: one.problems.map(({ by, note }) => ({ by, note })) } : {}),
    last_review: one.last ? { by: one.last.madeBy.name, at: one.last.ts } : null,
    ...(claim ? { claimed_by: claim.actor.name, until: claim.until, ...(claim.actor.id === ctx.actor.id ? { yours: true } : {}) } : {}),
    open_to_you: one.open && !own && (!claim || claim.actor.id === ctx.actor.id), ...(own ? { why_not: whyNot(one) } : {}),
  };
}

export const reviewOperations: Operation[] = [
  {
    name: 'review_board',
    description: 'What has to be read again since something changed, in small blocks that anybody may take who did not cause them alone. Alone: the open blocks. claim: reserves some. block: everything to read for one, with what changed marked, and its print. block with print, verdict and note: signs it. A review runs out when something under it changes. See the guide, topic reviews.',
    input: object({
      block: str('A block, by its key.'), verdict: str('What you found.', { enum: ['holds', 'problem'] }), print: str('The print that came with what you read.'), note: str('What you checked, or what is wrong and where.'),
      claim: strings('Blocks to reserve, by key.'), release: strings('Blocks of yours to give back.'), minutes: int('How long to reserve. Default 30, at most 240.'),
      kinds: list(str('A kind.', { enum: BLOCK_KINDS }), 'Only these.'), scene: str('Only what this scene touches.'), change: str('A proposed change: the blocks as they would be with it.'), ...PAGING,
    }),
    writes: true,
    run: (ctx, input) => {
      if (clearanceOf(ctx.actor) !== 'full') throw new RoomError('forbidden', 'A review reads everything on record, so it needs somebody who may see all of it.');
      const model = input.change ? ctx.after(input.change) : ctx.model;
      const all = reviewed(model);
      const find = (key: unknown): Reviewed => all.get(String(key)) ?? ((): never => { throw new RoomError('not_found', `There is no block "${String(key).slice(0, 120)}"${input.change ? '' : '. If it belongs to a draft, name its change as well'}.`); })();
      const reviewer = has(ctx.actor, 'author', 'coordinator', 'reviewer');
      const mayTake = (one: Reviewed): void => {
        if (!reviewer) throw new RoomError('missing_authority', 'Only a reviewer, a coordinator or the author can review a block.');
        if (!mayReview(model, one, ctx.actor)) throw new RoomError('missing_authority', causes(one).filter((by) => by.kind !== 'human').length > 1 ? `You had a hand in what changed in ${one.block.key}, so somebody who had none has to read it.` : `Only your own changes put ${one.block.key} on the board, so somebody else has to read it.`);
        const claim = claimOn(ctx, one.block.key);
        if (claim && claim.actor.id !== ctx.actor.id) throw new RoomError('leased', `${claim.actor.name} is reading ${one.block.key}.`, { until: claim.until });
      };

      const [claims, releases] = [asArray(input.claim).map(String), asArray(input.release).map(String)];
      if (claims.length || releases.length) {
        const mine = claimsOf(ctx, ctx.actor.id);
        const back = mine.filter((lease) => releases.some((key) => lease.scope.includes(scopeOf(ctx, key))));
        const fresh = [...new Set(claims)].map(find);
        for (const one of fresh) { mayTake(one); if (!one.open) throw new RoomError('invalid', `Nothing in ${one.block.key} has changed since it was last read.`); }
        const renewed = mine.filter((lease) => fresh.some((one) => lease.scope.includes(scopeOf(ctx, one.block.key))));
        const held = mine.filter((lease) => !back.includes(lease) && !renewed.includes(lease)).length + fresh.length;
        if (ctx.actor.kind === 'agent' && held > AT_ONCE) throw new RoomError('invalid', `At most ${AT_ONCE} blocks at a time, so that others can take some. Sign or release one first.`);
        const until = ctx.now + Math.min(240, Math.max(5, Number(input.minutes) || 30)) * 60_000;
        const written = ctx.write([...[...back, ...renewed].map((lease): Op => ({ op: 'release', id: lease.id })), ...fresh.map((one): Op => ({ op: 'lease', id: newId('lease'), scope: [scopeOf(ctx, one.block.key)], until }))]);
        return { ok: true, tx: written.tx, snapshot: written.snapshot, claimed: fresh.map((one) => one.block.key), released: back.length, ...(fresh.length ? { until, next: 'Read each with block, and sign it with block, print, verdict and note.' } : {}) };
      }

      if (input.block && input.verdict) {
        const one = find(input.block);
        const { key, kind, about } = one.block;
        if (input.verdict !== 'holds' && input.verdict !== 'problem') throw new RoomError('invalid', 'The verdict is holds or problem.');
        const note = String(input.note ?? '').trim().slice(0, 4000);
        if (!note && (ctx.actor.kind === 'agent' || input.verdict === 'problem')) throw new RoomError('invalid', input.verdict === 'problem' ? 'Say what is wrong, and where.' : 'Say in a line what you checked.');
        mayTake(one);
        if (input.print !== blockPrint(one.block)) throw new RoomError('stale_input', `${key} is not as you read it. Read it again and sign with the print that comes with it.`);
        if (!one.open && input.verdict === 'holds') return { ok: true, unchanged: true, note: 'Nothing in it has changed since it was last read.', snapshot: ctx.snapshot };
        if (kind === 'filed' && input.verdict === 'holds' && !logOf(model, about!)) throw new RoomError('invalid', `Nobody has written a continuity log for ${about}, so its facts are not on record.`);
        const ops: Op[] = [{ op: 'create', type: 'assertion', id: newId('sign'), data: { kind: 'block_review', block: key, verdict: input.verdict, ...(note ? { note } : {}), ...(input.verdict === 'holds' ? signing(model, key) : { print: input.print }), ...(input.change ? { change: String(input.change) } : {}) } }];
        if (kind === 'filed' && input.verdict === 'holds') ops.push({ op: 'create', type: 'assertion', id: newId('sign'), data: { kind: 'continuity_review', scene: about, revision: model.published(about!)!.id, fingerprint: continuityPrint(model, about!), stood: standsPrint(model, about!) } });
        // Whoever has read the whole plan has taken a second look at every part of it that is not their own.
        if (kind === 'whole_plan' && input.verdict === 'holds') for (const { record, by } of waiting(model)) if (one.block.pieces.has(`r|${record.id}`) && !by.some((maker) => maker.id === ctx.actor.id) && !(input.change && ctx.model.get(record.id)?.rev !== record.rev)) ops.push({ op: 'create', type: 'assertion', id: newId('sign'), data: { kind: 'second_look', target: record.id, print: printOf(record), parts: partsOf(record) } });
        const claim = claimOn(ctx, key);
        if (claim) ops.push({ op: 'release', id: claim.id });
        const written = ctx.write(ops);
        const left = [...reviewed(input.change ? ctx.after(input.change) : ctx.model).values()].filter((other) => other.open);
        return { ok: true, tx: written.tx, snapshot: written.snapshot, block: key, verdict: input.verdict, ...(input.verdict === 'problem' ? { next: 'It stays on the board until it is mended, or somebody who reads it again signs that it holds.' } : {}), still_open: left.length };
      }

      if (input.block) {
        const one = find(input.block);
        const flagged = new Map(one.flags.map((flag) => [flag.piece, flag]));
        // What changed comes first where the order does not matter, and stays in its place where it does.
        const told = one.flags.filter((flag) => flag.piece === WHOLE && flag.record).map((flag) => { const record = model.branch.heads.get(flag.record!)!; return { flag: flag.change, by: flag.by.map((by) => by.name), text: `The plan changed: ${JSON.stringify({ id: record.id, type: record.type, ...record.data })}` }; });
        const pieces = [...told, ...[...one.block.pieces].filter(([piece]) => piece !== WHOLE).map(([piece, { text }]) => ({ ...(flagged.has(piece) ? { flag: flagged.get(piece)!.change, by: flagged.get(piece)!.by.map((by) => by.name) } : {}), text: text() }))];
        if (one.block.kind === 'whole_plan') pieces.sort((a, b) => Number('flag' in a) - Number('flag' in b));
        let fits = 0;
        for (let size = 0, at = Number(input.cursor) || 0; at + fits < pieces.length && fits < 400; fits += 1) { size += pieces[at + fits]!.text.length + 60; if (size > AT_A_TIME && fits) break; }
        const paged = page(pieces, input.cursor, Math.min(Math.max(1, fits), Number(input.limit) || 150), 400);
        return {
          ...present(ctx, model, one), question: QUESTIONS[one.block.kind].title, how: QUESTIONS[one.block.kind].ask,
          gone: one.flags.filter((flag) => flag.change === 'gone').map((flag) => ({ what: flag.what, by: flag.by.map((by) => by.name) })), read: paged.items, total: paged.total,
          ...(paged.next_cursor ? { next_cursor: paged.next_cursor, print: null, more: 'The print comes with the last part.' } : { print: blockPrint(one.block) }), snapshot: ctx.snapshot,
        };
      }

      const kinds = asArray(input.kinds).map(String);
      const around = input.scene ? new Set([...blocksAround(model, ctx.need(input.scene, 'scene').id), ...blocksAfter(model, String(input.scene))]) : null;
      const open = [...all.values()].filter((one) => one.open && (!kinds.length || kinds.includes(one.block.kind)) && (!around || around.has(one.block.key))).map((one) => present(ctx, model, one));
      const order = (one: Record<string, unknown>): number => (one.yours ? 0 : one.open_to_you ? 1 : 2) * 100 + (one.far ? 50 : 0) + BLOCK_KINDS.indexOf(one.kind as typeof BLOCK_KINDS[number]);
      open.sort((a, b) => compare(order(a), order(b)) || compare(Number(b.flags), Number(a.flags)) || compare(String(a.block), String(b.block)));
      const paged = page(open, input.cursor, input.limit, 200);
      return {
        reviews: reviewsOf(model), open: open.length, open_to_you: open.filter((one) => one.open_to_you).length, blocks: paged.items, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}),
        note: open.length ? `${plural(open.length, 'block')} to read. Take the ones that are open to you, from the top: whether facts are on record comes before whether they agree.` : 'Nothing waits to be read again.', snapshot: ctx.snapshot,
      };
    },
  },
];
