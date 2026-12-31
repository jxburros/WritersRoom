import { checksOn, craftHabits } from '../core/craft/catalog.js';
import { saidTwice } from '../core/craft/habits.js';
import { bookPrint, lastRead, QUESTIONS, standing } from '../core/wholebook.js';
import { waiverStands } from '../core/eyes.js';
import { claims, MODE_SAYS, shares, slipsOfView, viewOf } from '../core/narrator.js';
import { cards, lastTest, lineOf, mistaken, narration, saidBy, sheetOf, slips, TRAITS, unsheeted } from '../core/voice.js';
import { trackedItems } from '../core/continuity.js';
import { plotLine, subplotsOf, whereOf } from '../core/subplots.js';
import fs from 'node:fs';
import path from 'node:path';
import { policyOf } from '../core/access.js';
import { moment } from '../core/deps.js';
import { certain, speeches, type Speech } from '../core/dialogue.js';
import { linksByTarget } from '../core/links.js';
import { interval, type Model } from '../core/model.js';
import { RULES, validate, type Finding } from '../core/rules.js';
import { pointSlice, spoken, wordCount, wordsOf } from '../core/text.js';
import { asArray, compare, groupBy, isObject, newId, page, RoomError } from '../core/util.js';
import { effects, exposures, factsAbout, holderOf, locationOf, type Effect } from '../core/world.js';
import { summary } from './ops-text.js';
import { brief } from './present.js';
import { bool, int, list, object, PAGING, SNAPSHOT, str, strings, type Ctx, type Operation } from './room.js';

/** The state of the story, the checks, and what is said in it. */

const lastWritten = (model: Model): string | undefined => model.scenes().filter((scene) => model.published(scene.id)).pop()?.id;

const shown = (ctx: Ctx, effect: Effect): Record<string, unknown> => ({
  ...(effect.place.scene ? { scene: effect.place.scene } : {}), value: effect.value, value_name: ctx.model.name(effect.value) || null, ...(effect.from ? { from: effect.from } : {}), ...(effect.mode ? { mode: effect.mode } : {}),
  basis: effect.basis, standing: effect.standing, ...(effect.links.length ? { links: effect.links } : {}), ...(effect.record ? { record: effect.record } : {}), ...(effect.why ? { why: effect.why } : {}),
});

const STRENGTH: Record<string, number> = { told: 1, believes: 2, suspects: 2, learns: 3 };

/** The findings of a scope for one actor, with those withheld that tell of something the actor may not see. */
export function findingsFor(ctx: Ctx, model: Model, options: Parameters<typeof validate>[1]): { visible: Finding[]; withheld: number } {
  const all = validate(model, options);
  const visible = all.filter((finding) => ctx.view.finding(finding));
  return { visible, withheld: ctx.view.full ? 0 : all.length - visible.length };
}

/** One line of speech with who said it, as far as that was reviewed. */
export interface Line { scene: string; reading: number; block: string; start: number; end: number; text: string; speaker: string | null; listeners: string[]; frame: string }

export function dialogueLines(model: Model, upTo?: number): Line[] {
  return model.scenes().filter((scene) => upTo === undefined || scene.index < upTo).flatMap((scene) => speeches(model, scene.id).map((one) => ({ scene: scene.id, reading: scene.index, block: one.block, start: one.start, end: one.end, text: one.text, speaker: certain(one) ? one.speaker : null, listeners: one.listeners, frame: one.frame })));
}

export const worldOperations: Operation[] = [
  {
    name: 'get_state',
    description: 'How things stand for one record at a point in the story, from one perspective: the facts that apply, and for an item who holds it, for a person where they are, what they hold and what they know. Each answer says what it rests on and how sure it is. What is only planned is listed as planned and never as the case. The perspective is the world (what is true), a character (what they believe) or the reader.',
    input: object({ object: str('The record.'), at: str('The point in the story: a scene, as "s15", "s15:entry" or "s15:exit". Default: the end of the last written scene.'), perspective: str('world, reader, or the id of a character. Default: world.'), snapshot: SNAPSHOT }, ['object']),
    run: (ctx, input) => {
      const { model, view } = ctx;
      const target = ctx.need(input.object);
      const last = lastWritten(model) ?? model.scenes()[0]?.id;
      const at = input.at || last ? moment(model, input.at, last) : null;
      const perspective = typeof input.perspective === 'string' && input.perspective ? input.perspective : 'world';
      if (perspective !== 'world' && perspective !== 'reader') ctx.need(perspective);
      const out: Record<string, unknown> = { object: brief(target), perspective, at: at ? `${at.scene}:${at.edge}` : null, facts: factsAbout(model, target.id, perspective, at ?? undefined).filter((fact) => view.sees(fact.id)), snapshot: ctx.snapshot };
      if (!at) return { ...out, note: 'There are no scenes yet, so only facts without a time can be given.' };
      const sees = (effect: Effect) => effect.links.every((id) => { const scene = id.startsWith('scan.') ? model.revision(id.split('.')[1])?.scene : model.get(id)?.data.scene; return !scene || view.text(scene); }) && view.sees(effect.value) && view.sees(effect.subject);
      if (perspective === 'world' && target.type === 'object' && target.data.kind === 'item') {
        const held = holderOf(model, target.id, at);
        out.holder = { id: view.sees(held.holder) ? held.holder : null, name: view.sees(held.holder) ? model.name(held.holder) || null : null, certainty: held.certainty, issues: held.issues, evidence: held.evidence.filter(sees).slice(0, 6).map((effect) => shown(ctx, effect)), ...(held.planned !== undefined && view.sees(held.planned) ? { planned: held.planned } : {}) };
      }
      if (perspective === 'world' && target.type === 'object' && (target.data.kind === 'person' || target.data.kind === 'group')) {
        const located = locationOf(model, target.id, at);
        out.location = { id: view.sees(located.place) ? located.place : null, name: view.sees(located.place) ? model.name(located.place) || null : null, certainty: located.certainty, evidence: located.evidence.filter(sees).map((effect) => shown(ctx, effect)) };
        const items = [...new Set(effects(model).filter((effect) => effect.kind === 'holder').map((effect) => effect.subject))].filter((item) => view.sees(item));
        out.holds = items.map((item) => ({ item, held: holderOf(model, item, at) })).filter(({ held }) => held.holder === target.id && held.certainty !== 'unknown').map(({ item, held }) => ({ id: item, name: model.name(item), certainty: held.certainty }));
        const place = model.place(at.scene, at.edge === 'entry' ? -1 : 1_000_000);
        const known = new Map<string, Effect>();
        for (const effect of effects(model)) {
          if (effect.kind !== 'knows' || effect.subject !== target.id || effect.standing !== 'accepted' || !sees(effect)) continue;
          if (effect.place.story === null || place.story === null || effect.place.story > place.story || (effect.place.story === place.story && effect.place.block > place.block)) continue;
          const before = known.get(String(effect.value));
          if (!before || (STRENGTH[effect.mode ?? 'learns'] ?? 0) >= (STRENGTH[before.mode ?? 'learns'] ?? 0)) known.set(String(effect.value), effect);
        }
        out.knows = [...known.values()].map((effect) => ({ what: effect.value, name: model.name(effect.value), state: effect.mode ?? 'learns', ...shown(ctx, effect) }));
        out.relationships = model.all('relationship').filter((one) => (one.data.from === target.id || one.data.to === target.id) && view.sees(one.id)).map((one) => ({ id: one.id, from: one.data.from, to: one.data.to, dimension: one.data.dimension, state: one.data.state, reason: one.data.reason ?? null, scene: one.data.scene ?? null, status: one.data.status ?? null }));
      }
      const planned = effects(model).filter((effect) => effect.standing === 'planned' && (effect.subject === target.id || effect.value === target.id) && sees(effect));
      if (planned.length) out.planned = planned.map((effect) => ({ kind: effect.kind, subject: effect.subject, ...shown(ctx, effect) }));
      return out;
    },
  },
  {
    name: 'get_reader_exposure',
    description: 'What a reader has met up to a position, in reading order: what was revealed, what was set up as a clue, and where each thing is first named, with the passages. A position is a scene ("s14": to its end) or a paragraph in it ("s14#p2").',
    input: object({ position: str('How far the reader has read.'), ...PAGING, snapshot: SNAPSHOT }, ['position']),
    run: (ctx, input) => {
      const { model, view } = ctx;
      const limit = model.readingPosition(input.position);
      if (!view.text(limit.scene)) throw new RoomError('not_found', `There is no scene with the id ${limit.scene}.`);
      const found = exposures(model, limit).filter((exposure) => view.sees(exposure.subject) && view.text(exposure.scene));
      const paged = page(found, input.cursor, input.limit, 200);
      return { position: input.position, exposures: paged.items.map((exposure) => ({ subject: exposure.subject, name: model.name(exposure.subject), kind: exposure.kind, scene: exposure.scene, links: exposure.links })), total: paged.total, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}), snapshot: ctx.snapshot };
    },
  },
  {
    name: 'validate',
    description: 'Runs the checks on scenes, a book or everything, and gives each finding with its rule, what was expected and found, the evidence, the basis (text: the words; structured: accepted annotations and state; editorial: a person\'s judgement) and the outcome: pass, fail, unknown or not applicable. No model is called. The same snapshot gives the same findings in the same order.',
    input: object({ scenes: strings('Only these scenes.'), revision: str('With exactly one scene: check it as if this revision, such as a draft, were its published text.'), change: str('Check everything as it would be after this proposed change.'), book: str('Only this book.'), rules: strings('Only these rules, such as CONT-01 (guide topic rules).'), include_passing: bool('Also give checks that pass or do not apply. Default: only what is open.'), ...PAGING, snapshot: SNAPSHOT }),
    run: (ctx, input) => {
      let { model } = ctx;
      let scenes: string[] | undefined = asArray(input.scenes).map(String);
      if (input.change) model = ctx.after(input.change);
      if (typeof input.revision === 'string' && input.revision) {
        if (scenes.length !== 1) throw new RoomError('invalid', 'To check a draft, name the one scene it is of.');
        const revision = model.revision(input.revision);
        if (!revision || revision.scene !== scenes[0]) throw new RoomError('not_found', `Scene ${scenes[0]} has no revision ${input.revision}.`);
        if (model.get(scenes[0])?.data.revision !== revision.id) model = ctx.preview([{ op: 'patch', id: scenes[0]!, set: { revision: revision.id } }]);
      }
      if (input.book) scenes = model.scenes().filter((scene) => scene.book === input.book && (!scenes!.length || scenes!.includes(scene.id))).map((scene) => scene.id);
      if (!scenes.length && !input.book) scenes = undefined;
      for (const scene of scenes ?? []) ctx.need(scene, 'scene');
      const { visible, withheld } = findingsFor(ctx, model, { ...(scenes ? { scenes } : {}), rules: asArray(input.rules).map(String) });
      const listed = input.include_passing === true ? visible : visible.filter((finding) => finding.outcome !== 'pass' && finding.outcome !== 'not_applicable');
      const paged = page(listed, input.cursor, input.limit, 200);
      return {
        snapshot: ctx.fixed ? input.snapshot : ctx.snapshot, branch: ctx.branch, rules: Object.fromEntries(Object.entries(RULES).map(([id, rule]) => [id, rule.version])), ...summary(visible),
        findings: paged.items, total: paged.total, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}), ...(withheld ? { withheld: 'Some findings concern things you are not shown. They went to a reviewer who may see them.' } : {}),
      };
    },
  },
  {
    name: 'resolve_finding',
    description: 'Records a decision on a finding that is not a pass: waive it or note why it stands. The decision names who made it, why, and exactly what it was made on; it stops applying when that changes. It never turns the finding into a pass. A blocking finding can only be waived by those the project lets.',
    input: object({ finding: str('The key of the finding.'), reason: str('Why.'), disposition: str('waive (approval may go ahead), or note (only recorded).'), change: str('A proposed change, to decide on a finding of the text as it would be after it.'), withdraw: str('Instead: the id of a waiver to take back.') }, ['finding']),
    writes: true,
    run: (ctx, input) => {
      if (typeof input.withdraw === 'string' && input.withdraw) {
        const waiver = ctx.need(input.withdraw, 'waiver');
        const written = ctx.write([{ op: 'patch', id: waiver.id, set: { withdrawn: true }, base: waiver.rev }]);
        return { ok: true, tx: written.tx, snapshot: written.snapshot };
      }
      if (typeof input.reason !== 'string' || !input.reason.trim()) throw new RoomError('invalid', 'Say why.');
      const change = input.change ? ctx.need(input.change, 'change') : undefined;
      const model = change && change.data.status === 'proposed' ? ctx.preview(change.data.ops) : ctx.model;
      const scene = String(input.finding).split(':')[1];
      const finding = validate(model, scene && scene !== '-' ? { scenes: [scene] } : {}).find((one) => one.key === input.finding && ctx.view.finding(one));
      if (!finding) throw new RoomError('not_found', `There is no finding with the key ${String(input.finding).slice(0, 120)} now.`);
      if (finding.outcome === 'pass' || finding.outcome === 'not_applicable') throw new RoomError('invalid', 'That check passes. There is nothing to decide.');
      const disposition = input.disposition === 'note' ? 'note' : 'waive';
      const policy = policyOf(model.project());
      if (disposition === 'waive' && finding.severity === 'block' && (finding.rule === 'NAME-01' || finding.rule === 'BAN-01') && ctx.actor.kind !== 'human') {
        throw new RoomError('missing_authority', 'This is on the ban list: names and phrases that AI models fall back on. Only a person can let one through. Change the words.', { finding: finding.key });
      }
      if (disposition === 'waive' && finding.severity === 'block' && !ctx.actor.roles.some((role) => policy.waiveBlocking.includes(role))) {
        throw new RoomError('missing_authority', `This finding blocks approval. Only ${policy.waiveBlocking.join(' or ')} can waive it. You can correct the prose or the connection, propose a change to the plan, or ask for the exception.`, { finding: finding.key, may_waive: policy.waiveBlocking });
      }
      const id = newId('waiver');
      const written = ctx.write([{ op: 'create', type: 'waiver', id, data: { finding: finding.key, rule: finding.rule, ruleVersion: finding.version, deps: finding.deps, ...(finding.scene ? { scene: finding.scene } : {}), outcome: finding.outcome, severity: finding.severity, disposition, reason: input.reason.trim().slice(0, 4000) } }]);
      const stands = waiverStands(change && change.data.status === 'proposed' ? ctx.preview(change.data.ops) : ctx.model, ctx.model.get(id)!);
      return { ok: true, id, tx: written.tx, snapshot: written.snapshot, finding: finding.key, outcome: finding.outcome, ...(stands ? {} : { waits: 'You wrote this text, or it concerns the plan as a whole, so this counts once somebody else has agreed to it with second_look.' }), note: 'The finding stays as it is. This decision stops applying when what it rests on changes.' };
    },
  },
  {
    name: 'get_timeline',
    description: 'The story in both of its orders: scenes as they are read and where each falls in story time, events with what must come before them and where the manuscript shows them, also those nobody reads: what happens out of sight while the story runs, and what happened before it began, with when the reader is to learn of each. Things that are kept track of (tracked: true on an object): where each is, who has it, what it can do and what is left of it, and its history. Subplots step by step, seen or unseen, and where they stood still. Threads with where they last moved.',
    input: object({ snapshot: SNAPSHOT }),
    run: (ctx) => {
      const { model, view } = ctx;
      const ranks = model.storyRanks();
      const byTarget = linksByTarget(model);
      const line = plotLine(model, view.full ? undefined : (link) => view.link(link)).filter((step) => view.sees(step.id));
      const stepOf = new Map(line.map((step) => [step.id, step]));
      const depicted = (id: string) => (byTarget.get(id) ?? []).filter((link) => link.qualifies && view.link(link)).map((link) => ({ scene: link.scene, relation: link.relation, link: link.id }));
      return {
        scenes: model.scenes().filter((scene) => view.text(scene.id)).map((scene) => ({
          id: scene.id, title: scene.data.title ?? null, chapter: scene.chapter, reading: scene.index + 1, story_rank: ranks.get(scene.id) ?? null, time: scene.data.time ?? null, ...interval(scene.data.time), location: scene.data.location ?? null, pov: scene.data.pov ?? null,
          written: Boolean(model.published(scene.id)), frames: model.frames(scene.id).filter((frame) => frame.mode !== 'present').map((frame) => ({ id: frame.id, mode: frame.mode, time: frame.time ?? null })),
        })),
        events: model.all('event').filter((event) => view.sees(event.id)).map((event) => ({
          id: event.id, title: event.data.title, status: event.data.status ?? 'proposed', authority: event.data.authority ?? null, scene: event.data.scene ?? null, time: event.data.time ?? null, participants: event.data.participants ?? [],
          after: [...(event.data.prerequisites ?? []), ...(event.data.after ?? [])], before: event.data.before ?? [], causes: event.data.causes ?? [], effects: event.data.effects ?? [], shown_in: depicted(event.id),
          ...(event.data.description ? { description: event.data.description } : {}), where: whereOf(event.data), during: event.data.during ?? null, when: event.data.when ?? null, threads: (event.data.threads ?? []).filter((id: string) => view.sees(id)), known_by: (event.data.knownBy ?? []).filter((id: string) => view.sees(id)),
          learned: stepOf.get(event.id)?.learned ?? null, reader: stepOf.get(event.id)?.state ?? 'open',
        })).sort((a, b) => compare(model.scene(a.shown_in[0]?.scene ?? a.scene)?.index ?? 1e9, model.scene(b.shown_in[0]?.scene ?? b.scene)?.index ?? 1e9) || compare(a.id, b.id)),
        /** Every event in the order it happens: before the story, then scene by scene, seen and unseen. */
        order: line.map((step) => step.id),
        /** Things that are kept track of, with where they have been and what they can do. */
        items: trackedItems(model).filter((one) => view.sees(one.id)).map((one) => ({ ...one, name: model.name(one.id), description: model.get(one.id)!.data.description ?? null, power: model.get(one.id)!.data.power ?? null, turns: one.turns.filter((turn) => (!turn.scene || view.text(turn.scene)) && (!turn.event || view.sees(turn.event))).map((turn) => ({ ...turn, ...(turn.event ? { event_title: model.name(turn.event), when: model.get(turn.event)!.data.when ?? null } : {}) })) })),
        subplots: subplotsOf(model, view.full ? undefined : (link) => view.link(link)).filter((one) => view.sees(one.id)).map((one) => ({
          id: one.id, name: one.record.data.name, kind: one.record.data.kind, state: one.record.data.plot?.state ?? 'open', question: one.record.data.plot?.question ?? null, stakes: one.record.data.plot?.stakes ?? null, next: one.record.data.plot?.next ?? null, steps: one.steps.map((step) => step.id).filter((id) => view.sees(id)),
          moves: [...one.moves].map(([scene, where]) => ({ scene, where })), at_most_quiet: one.most, quiet: one.quiet,
        })),
        threads: model.all('object').filter((thread) => ['promise', 'thread', 'arc', 'clue', 'secret'].includes(thread.data.kind) && view.sees(thread.id)).map((thread) => {
          const moves = depicted(thread.id).filter((move) => move.relation !== 'named');
          return { id: thread.id, name: thread.data.name, kind: thread.data.kind, state: thread.data.plot?.state ?? 'open', question: thread.data.plot?.question ?? null, stakes: thread.data.plot?.stakes ?? null, by: thread.data.plot?.by ?? null, reveal_after: thread.data.revealAfter ?? null, moves, last: moves.map((move) => move.scene).sort((a, b) => compare(model.scene(a)?.index ?? 0, model.scene(b)?.index ?? 0)).pop() ?? null };
        }),
        snapshot: ctx.snapshot,
      };
    },
  },
  {
    name: 'dialogue',
    description: 'Lines a character has said, with scene and listener, from accepted speaker connections and the cues of a script. To take the dialogue out of the story, use extract_dialogue. With before, only lines from earlier in reading order than that scene, so that nothing from later leaks into a draft. With compare, the lines of the given text that repeat or nearly repeat something said before, each beside the earlier passage.',
    input: object({ speaker: str('The character.'), listener: str('Only lines said to this character.'), before: str('Only lines from before this scene.'), compare: str('New dialogue to set against what was said before.'), limit: int('How many lines at most.') }),
    run: (ctx, input) => {
      const { model, view } = ctx;
      const speaker = input.speaker ? ctx.need(input.speaker) : undefined;
      const upTo = input.before ? model.needScene(input.before).index : undefined;
      const lines = dialogueLines(model, upTo).filter((line) => view.text(line.scene) && (!line.speaker || view.sees(line.speaker)));
      const present = (line: Line) => ({ scene: line.scene, scene_title: model.scene(line.scene)?.data.title ?? null, block: line.block, start: line.start, end: line.end, text: line.text, speaker: line.speaker, speaker_name: model.name(line.speaker) || null, listeners: line.listeners, ...(line.frame !== 'main' ? { frame: line.frame } : {}) });
      const out: Record<string, unknown> = {};
      if (speaker) {
        const mine = lines.filter((line) => line.speaker === speaker.id && (!input.listener || line.listeners.includes(input.listener)));
        out.speaker = { id: speaker.id, name: model.name(speaker.id), voice: speaker.data.voice ?? null };
        out.lines = mine.slice(-Math.min(100, Math.max(1, Number(input.limit) || 20))).map(present);
        out.total = mine.length;
        out.unattributed = lines.filter((line) => !line.speaker).length;
      }
      if (typeof input.compare === 'string' && input.compare.trim()) {
        const matches: unknown[] = [];
        const pool = speaker ? lines.filter((line) => line.speaker === speaker.id || !line.speaker) : lines;
        const said = spoken(input.compare).length ? spoken(input.compare) : [{ start: 0, end: Array.from(input.compare).length, text: input.compare }];
        for (const span of said) {
          const words = wordsOf(span.text);
          if (words.length < 3) continue;
          const grams = new Set<string>();
          for (let at = 0; at + 4 <= words.length; at += 1) grams.add(words.slice(at, at + 4).join(' '));
          for (const line of pool) {
            const theirs = wordsOf(line.text);
            const same = theirs.join(' ') === words.join(' ');
            let shared = '';
            if (!same) for (let at = 0; at + 4 <= theirs.length; at += 1) if (grams.has(theirs.slice(at, at + 4).join(' '))) { shared = theirs.slice(at, at + 4).join(' '); break; }
            if (same || shared) matches.push({ new: pointSlice(input.compare, span.start, span.end), kind: same ? 'same line' : 'same words', ...(shared ? { shared } : {}), earlier: present(line) });
          }
        }
        out.matches = matches.slice(0, 50);
      }
      if (!speaker && !input.compare) out.speakers = [...new Set(lines.map((line) => line.speaker).filter(Boolean))].map((id) => ({ id, name: model.name(id), lines: lines.filter((line) => line.speaker === id).length }));
      return { ...out, snapshot: ctx.snapshot };
    },
  },
  {
    name: 'read_book',
    description: 'The whole book, for one pair of eyes. Without answers: the questions to read it with, what the prose does again and again (with every place), sentences that come twice, and what the last reading found. Read the text with export or read_scene first, all of it. With answers and problems: files the reading. Each problem names its scene and quotes its words, and stays open until those words are gone or somebody decides on it.',
    input: object({ book: str('The book. Default: the first.'), change: str('As it would be after this proposed change.'), answers: list(object({ question: str('Its id.'), answer: str('What you found.') }, ['question', 'answer']), 'An answer to every question.'), problems: list(object({ question: str('The question it came up with.'), scene: str('The scene.'), quote: str('Its words, exactly.'), what: str('What is wrong, for a reader.'), weight: str('heavy if it has to be dealt with, light if it is worth a thought.', { enum: ['heavy', 'light'] }) }, ['scene', 'quote', 'what']), 'What does not work.'), snapshot: SNAPSHOT }),
    writes: true,
    run: (ctx, input) => {
      const model = input.change ? ctx.after(input.change) : ctx.model;
      const book = input.book ? ctx.need(input.book, 'book').id : model.scenes().find((scene) => model.published(scene.id))?.book ?? null;
      const mine = model.scenes().filter((scene) => (scene.book ?? null) === book && model.published(scene.id));
      if (asArray(input.answers).length) {
        if (mine.some((scene) => !ctx.view.text(scene.id))) throw new RoomError('forbidden', 'You may not read all of this book.');
        const answers = asArray(input.answers).filter(isObject).map((one) => ({ question: String(one.question), answer: String(one.answer ?? '').trim().slice(0, 4000) })).filter((one) => one.answer);
        const open = QUESTIONS.filter((one) => !answers.some((other) => other.question === one.id));
        if (open.length) throw new RoomError('invalid', `These questions have no answer: ${open.map((one) => `${one.id} (${one.ask})`).join(' ')}`);
        if (ctx.actor.kind === 'agent' && mine.length && mine.filter((scene) => model.published(scene.id)!.version.madeBy.id === ctx.actor.id).length * 2 > mine.length) throw new RoomError('missing_authority', 'You wrote most of this book, so somebody else has to read it whole.');
        const problems = asArray(input.problems).filter(isObject).slice(0, 60).map((one) => {
          const scene = ctx.need(one.scene, 'scene').id;
          const quote = String(one.quote ?? '').trim();
          if (!quote || !model.blocks(scene).some((block) => block.text.includes(quote))) throw new RoomError('invalid_anchor', `These words are not in one paragraph of ${scene}: "${quote.slice(0, 120)}".`);
          return { question: String(one.question ?? 'other'), scene, quote: quote.slice(0, 600), what: String(one.what ?? '').trim().slice(0, 1500), weight: one.weight === 'light' ? 'light' : 'heavy' };
        });
        const id = newId('report');
        const written = ctx.write([{ op: 'create', type: 'report', id, data: { kind: 'whole_book', text: `Read whole, ${mine.length} scenes.`, ...(book ? { book } : {}), scenes: mine.length, print: bookPrint(model, book), seen: Object.fromEntries(mine.flatMap((one) => { const text = model.published(one.id); return text ? [[one.id, text.id]] : []; })), answers, problems } }]);
        return { ok: true, id, tx: written.tx, snapshot: written.snapshot, problems: problems.length };
      }
      const last = lastRead(model, book);
      return {
        book, scenes: mine.map((scene) => scene.id), questions: QUESTIONS, habits: craftHabits(model).map(({ says_all: _says, severity: _severity, ...one }) => ({ ...one, spots: one.spots.filter((spot) => ctx.view.text(spot.scene)) })), twice: checksOn(model).has('craft.said_twice') ? saidTwice(model).filter((one) => ctx.view.text(one.scene)) : [],
        last: last ? { by: last.by, at: last.at, scenes: last.scenes, same_text: last.print === bookPrint(model, book), answers: last.answers, problems: last.problems.map((one) => ({ ...one, stands: standing(model, last).includes(one) })) } : null, snapshot: ctx.snapshot,
      };
    },
  },
  {
    name: 'get_narrator',
    description: 'Who tells the book: each scene with its teller, whose view it has and what that teller can know; how much of the book each character has against what is planned for them; where the telling leaves its place; and for a teller who is not to be trusted, what they say beside what happened.',
    input: object({ change: str('As it would be after this proposed change.'), book: str('Only this book.'), snapshot: SNAPSHOT }),
    run: (ctx, input) => {
      const model = input.change ? ctx.after(input.change) : ctx.model;
      const { view } = ctx;
      if (input.book) ctx.need(input.book, 'book');
      const scenes = model.scenes().filter((scene) => view.text(scene.id) && (!input.book || scene.book === input.book));
      const tellers = model.all('object').filter((one) => one.data.kind === 'narrator' && view.sees(one.id));
      return {
        narrators: tellers.map((one) => ({ id: one.id, name: one.data.name, ...one.data.narrator, never: (one.data.narrator?.never ?? []).filter((id: string) => view.sees(id)), means: MODE_SAYS[one.data.narrator?.mode as keyof typeof MODE_SAYS] ?? null })),
        scenes: scenes.map((scene) => { const { teller, focus } = viewOf(model, scene); return { scene: scene.id, title: scene.data.title ?? null, narrator: teller?.id ?? null, focus: focus && view.sees(focus) ? focus : null }; }),
        shares: shares(model, input.book ? String(input.book) : undefined).filter((one) => view.sees(one.who)).map((one) => ({ ...one, name: model.name(one.who) })), slips: slipsOfView(model).filter((one) => view.text(one.scene) && [one.whom, one.record].every((id) => !id || view.sees(id))),
        claims: claims(model).filter((one) => view.sees(one.id) && view.sees(one.subject) && (!one.scene || view.text(one.scene))).map((one) => ({ ...one, teller_name: model.name(one.who), subject_name: model.name(one.subject) })), snapshot: ctx.snapshot,
      };
    },
  },
  {
    name: 'get_voice',
    description: 'How the book sounds: the narration of every scene measured (length of sentences, contractions, comparisons and so on) against what is usual for its teller, and each character with their voice sheet, how they have spoken, and lines that are not theirs. With blind: lines without names, to say who speaks. With answers: scores them, and keeps the result.',
    input: object({ change: str('As it would be after this proposed change.'), blind: bool('Give a blind test.'), seed: str('Any word: another one draws other lines.'), each: int('Lines for each speaker. Default 4.'), speakers: strings('Only these.'), answers: list(object({ line: str('The line, by id.'), speaker: str('Who you think speaks: an id.') }, ['line', 'speaker']), 'Your answers to a blind test. Give them all, and do not look anything up.'), snapshot: SNAPSHOT }),
    writes: true,
    run: (ctx, input) => {
      const model = input.change ? ctx.after(input.change) : ctx.model;
      const { view } = ctx;
      const open = new Set(model.scenes().filter((scene) => view.text(scene.id)).map((scene) => scene.id));
      const speakers = asArray(input.speakers).map((id) => ctx.need(id, 'object').id);
      if (asArray(input.answers).length) {
        const given = asArray(input.answers).filter(isObject);
        const lost: string[] = [];
        const heard = given.flatMap((one) => { const line = lineOf(model, String(one.line)); if (!line?.speaker || !open.has(line.scene)) { lost.push(String(one.line)); return []; } return [{ line: String(one.line), speaker: line.speaker, answer: model.get(String(one.speaker))?.type === 'object' ? String(one.speaker) : 'unknown' }]; });
        if (!heard.length) throw new RoomError('invalid', 'None of these lines is in the text. Answer with the ids that the blind test gave, and the same change.');
        const right = heard.filter((one) => one.answer === one.speaker).length;
        const id = newId('report');
        const written = ctx.write([{ op: 'create', type: 'report', id, data: { kind: 'voice_test', text: `Knew the speaker of ${right} of ${heard.length} lines.`, heard } }]);
        return { ok: true, id, tx: written.tx, right, of: heard.length, ...(lost.length ? { not_scored: lost, note: 'These lines are not in the text any more, or nobody is known to say them.' } : {}), missed: heard.filter((one) => one.answer !== one.speaker).map((one) => ({ text: lineOf(model, one.line)!.text, scene: lineOf(model, one.line)!.scene, speaker: model.name(one.speaker), heard_as: model.name(one.answer) || one.answer })), too_close: mistaken({ id, by: ctx.actor.name, heard, taken: { right, of: heard.length } }).map((one) => ({ ...one, name: model.name(one.speaker) })) };
      }
      if (input.blind === true) {
        const drawn = cards(model, { speakers, each: Number(input.each) || 4, seed: String(input.seed ?? ''), scenes: open });
        return { lines: drawn.map(({ line, text, choices }) => ({ line, text, choices })), speakers: [...new Set(drawn.map((card) => card.speaker))].sort(compare).map((id) => ({ id, name: model.name(id) })), note: 'Each line was said by one of its four choices. Say which, from the sound of it alone, and send the answers, with the same change if there was one.', snapshot: ctx.snapshot };
      }
      const { scenes, usual } = narration(model);
      const test = lastTest(model);
      const people = model.all('object').filter((one) => one.data.kind === 'person' && view.sees(one.id) && (!speakers.length || speakers.includes(one.id))).map((one) => ({ id: one.id, name: model.name(one.id), lines: saidBy(model, one.id).filter((line) => open.has(line.scene)) })).filter((one) => one.lines.length).sort((a, b) => b.lines.length - a.lines.length);
      return {
        traits: Object.fromEntries(Object.entries(TRAITS).map(([id, trait]) => [id, trait.says])), narrators: [...usual].map(([id, measure]) => ({ id: id || null, name: model.name(id) || null, usual: measure })),
        narration: scenes.filter((one) => open.has(one.scene)).map((one) => ({ ...one, title: model.scene(one.scene)?.data.title ?? null })),
        characters: people.map((one) => ({ id: one.id, name: one.name, lines: one.lines.length, words_a_line: Math.round((one.lines.reduce((sum, line) => sum + wordCount(line.text), 0) / one.lines.length) * 10) / 10, sheet: sheetOf(model, one.id), ...(unsheeted(model).some((other) => other.id === one.id) ? { needs_a_sheet: true } : {}) })),
        slips: slips(model).filter((one) => open.has(one.scene) && view.sees(one.speaker)).map((one) => ({ ...one, name: model.name(one.speaker) })), last_test: test ? { by: test.by, ...test.taken, changed_since: test.taken.of - test.heard.length, too_close: mistaken(test).map((one) => ({ ...one, name: model.name(one.speaker) })) } : null, snapshot: ctx.snapshot,
      };
    },
  },
  {
    name: 'extract_dialogue',
    description: 'Only what is said, taken out of the story in reading order: all of it, or the lines of some characters. Works on prose and scripts. Each line says how its speaker is known: reviewed (an accepted connection), cue (a script), proposed, or a guess from the words around it: tag ("said Cal") or beat (Cal does something in the same paragraph). A line nobody can be given to has no speaker. To settle one, add a "speaks" connection.',
    input: object({
      speakers: strings('Only these characters. Default: everybody, with lines of unknown speakers.'), scenes: strings('Only these scenes.'), book: str('Only this book.'), revision: str('With one scene: this revision of it, such as a draft.'), sure: bool('Leave out guesses and proposals: only reviewed speakers and script cues.'),
      unknown: bool('Only the lines whose speaker is not known.'), format: str('lines (default), or text to read or save.', { enum: ['lines', 'text'] }), to_folder: bool('Save the text in the project folder under export/.'), ...PAGING, snapshot: SNAPSHOT,
    }),
    run: (ctx, input) => {
      const { model, view } = ctx;
      const wanted = asArray(input.speakers).map((id) => ctx.need(id).id);
      const only = asArray(input.scenes).map((id) => ctx.need(id, 'scene').id);
      if (input.book) ctx.need(input.book, 'book');
      if (input.revision && (only.length !== 1 || model.revision(input.revision)?.scene !== only[0])) throw new RoomError(only.length === 1 ? 'not_found' : 'invalid', only.length === 1 ? `Scene ${only[0]} has no revision ${input.revision}.` : 'To read a draft, name the one scene it is of.');
      const all = model.scenes().filter((scene) => view.text(scene.id) && (!only.length || only.includes(scene.id)) && (!input.book || scene.book === input.book)).flatMap((scene) => {
        const revision = input.revision ? String(input.revision) : undefined;
        const open = new Set(model.blocks(scene.id, revision).slice(0, view.blocksUpTo(scene.id)).map((block) => block.id));
        return speeches(model, scene.id, revision).filter((one) => open.has(one.block)).map((one): Speech & { scene: string } => {
          // A speaker the asker may not know of is not known to them. A guess is no answer where only certain ones are asked for.
          const known = one.speaker && view.sees(one.speaker) && (input.sure !== true || certain(one));
          return { ...one, scene: scene.id, ...(known ? {} : { speaker: null, how: null }), listeners: one.listeners.filter((id) => view.sees(id)) };
        });
      });
      const found = all.filter((one) => (input.unknown === true ? !one.speaker : !wanted.length || (one.speaker !== null && wanted.includes(one.speaker))));
      const speakers = [...groupBy(all.filter((one) => one.speaker), (one) => one.speaker!)].map(([id, lines]) => ({ id, name: model.name(id), lines: lines.length, words: lines.reduce((sum, one) => sum + wordCount(one.text), 0), guessed: lines.filter((one) => !certain(one)).length })).sort((a, b) => compare(b.lines, a.lines) || compare(a.name, b.name));
      const totals = { total: found.length, words: found.reduce((sum, one) => sum + wordCount(one.text), 0), guessed: found.filter((one) => one.speaker && !certain(one)).length, unattributed: all.filter((one) => !one.speaker).length, speakers };
      if (input.format === 'text' || input.to_folder === true) {
        const scenes = [...groupBy(found, (one) => one.scene)].map(([id, lines]) => `## ${model.scene(id)!.index + 1}. ${model.scene(id)!.data.title ?? id}\n\n${lines.map((one) => (wanted.length === 1 ? one.text : `${one.speaker ? model.name(one.speaker) : one.cue ?? '(not known)'}: ${one.text}`)).join('\n\n')}`);
        const text = `# ${wanted.length ? `${wanted.map((id) => model.name(id)).join(' and ')}: dialogue` : 'Dialogue'}\n\n${scenes.join('\n\n')}\n`;
        if (input.to_folder === true) {
          const name = `dialogue${wanted.map((id) => `-${id.replace(/[^A-Za-z0-9_-]/g, '')}`).join('').slice(0, 80)}.md`;
          const dir = path.join(ctx.room.dir, 'export');
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, name), text);
          return { ok: true, file: path.posix.join(path.basename(ctx.room.dir), 'export', name), ...totals };
        }
        const cut = text.length > 30_000;
        return { ...totals, text: cut ? text.slice(0, 30_000) : text, ...(cut ? { cut: true, note: 'Only the beginning fits here. Ask for fewer scenes, or use to_folder to get all of it as a file.' } : {}), snapshot: ctx.snapshot };
      }
      const paged = page(found, input.cursor, input.limit, 200);
      return {
        ...totals, lines: paged.items.map((one) => ({ scene: one.scene, scene_title: model.scene(one.scene)?.data.title ?? null, block: one.block, start: one.start, end: one.end, text: one.text, speaker: one.speaker, speaker_name: model.name(one.speaker) || one.cue || null, how: one.how, ...(one.extension ? { extension: one.extension } : {}), ...(one.listeners.length ? { listeners: one.listeners } : {}), ...(one.frame !== 'main' ? { frame: one.frame } : {}) })),
        ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}), snapshot: ctx.snapshot,
      };
    },
  },
];
