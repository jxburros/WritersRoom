import { dropAgreed, ignoreAgreed } from './eyes.js';
import { sceneLinks, type LinkView } from './links.js';
import type { Model, SceneInfo } from './model.js';
import { positionOf, scoringOf } from './points.js';
import type { Version } from './state.js';
import { asArray, compare } from './util.js';

/**
 * Tropes and techniques that were planned, at the size they are meant at. A
 * trope of a scene is over within it. One of a chapter or of the whole book is
 * set up in one place, built on in others and lands in a last one, and whoever
 * writes any of these has to know which it is.
 */

export const STAGES = ['setup', 'build', 'payoff'] as const;
export type Stage = typeof STAGES[number];
export interface Planned { technique: string; note?: string; dropped?: string; /** lean, subvert, ignore or avoid: what is done with it. */ stance?: string; how?: string; why?: string; /** Turned over on purpose: the reader is to expect it, and get something else. */ inverted?: boolean; /** For a chapter or a book: the scene by whose end it has landed, or how far through the book, from 0 to 1. */ by?: string | number }
export interface Use { link: LinkView; stage: Stage | null; accepted: boolean; scene: string }
export interface Trope extends Planned { /** Somebody wants it dropped, and nobody else has agreed yet: until then it is still planned. */ asked?: string; level: 'scene' | 'chapter' | 'book'; of: string; name: string; uses: Use[]; /** The scene by whose end it is due, if that scene is known. */ due: string | null; state: 'done' | 'waiting' | 'missing' | 'under_way' | 'ahead' }

const listed = (record: Version | undefined): Planned[] => asArray(record?.data.techniques as Planned[]).filter((one) => one && typeof one === 'object');

export function tropesOf(model: Model): Trope[] {
  return model.memo('tropes', () => {
    const { techniques, scenes: length } = scoringOf(model);
    const all = model.scenes();
    const out: Trope[] = [];
    const add = (level: Trope['level'], record: Version, scenes: SceneInfo[], dueFor: (one: Planned) => { scene: string | null; past: boolean }) => {
      for (const given of listed(record)) {
        let one: Planned & { asked?: string } = given.dropped && !dropAgreed(model, record.id, given.technique) ? { ...given, dropped: undefined, asked: given.dropped } : given;
        // Left out on purpose, with why: it is not to land, once somebody else has agreed.
        if (!one.dropped && (given.stance === 'ignore' || given.stance === 'avoid') && given.why) one = ignoreAgreed(model, record.id, given.technique) ? { ...one, dropped: `left out on purpose: ${given.why}` } : { ...one, asked: `left out on purpose: ${given.why}` };
        const uses = scenes.flatMap((scene) => sceneLinks(model, scene.id).links.filter((link) => link.relation === 'uses_technique' && link.detail.technique === one.technique && link.validity === 'current' && link.review !== 'rejected').map((link): Use => ({ link, stage: STAGES.find((stage) => stage === link.detail.stage) ?? null, accepted: link.qualifies, scene: scene.id })));
        // Setting something up is not doing it, whatever the size.
        const lands = uses.filter((use) => use.stage === 'payoff' || use.stage === null);
        const { scene, past } = dueFor(one);
        const state = one.dropped ? 'done' : lands.some((use) => use.accepted) ? 'done' : past ? (lands.length ? 'waiting' : 'missing') : uses.length ? 'under_way' : 'ahead';
        out.push({ ...one, level, of: record.id, name: techniques.get(one.technique)?.name ?? one.technique.replace(/_/g, ' '), uses, due: scene, state });
      }
    };
    for (const scene of all) { const record = model.get(scene.id); if (record) add('scene', record, [scene], () => ({ scene: scene.id, past: Boolean(model.published(scene.id)) })); }
    const by = (one: Planned, scenes: SceneInfo[], end: { scene: string | null; past: boolean }): { scene: string | null; past: boolean } => {
      if (typeof one.by === 'string' && model.scene(one.by)) return { scene: one.by, past: Boolean(model.published(one.by)) };
      if (typeof one.by === 'number') { const at = scenes.find((scene) => positionOf(model, scene) >= (one.by as number) - 0.001); return { scene: at?.id ?? null, past: Boolean(at && model.published(at.id)) }; }
      return end;
    };
    for (const chapter of [...model.all('chapter')].sort((a, b) => compare(a.data.order ?? 0, b.data.order ?? 0))) {
      const scenes = all.filter((scene) => scene.chapter === chapter.id);
      const last = scenes[scenes.length - 1];
      add('chapter', chapter, scenes, (one) => by(one, scenes, { scene: last?.id ?? null, past: Boolean(last && scenes.every((scene) => model.published(scene.id))) }));
    }
    for (const book of model.all('book')) {
      const scenes = all.filter((scene) => scene.book === book.id && scene.placed);
      const last = scenes[scenes.length - 1];
      // Until the outline reaches the end of the book, its last scene is not the end.
      const whole = scenes.length >= (length ?? 0);
      add('book', book, scenes, (one) => by(one, scenes, { scene: whole ? last?.id ?? null : null, past: Boolean(last && whole && scenes.every((scene) => model.published(scene.id))) }));
    }
    return out;
  });
}

/** What the writer of a scene has to know of the larger tropes it stands in. */
export function tropesBrief(model: Model, scene: SceneInfo): string {
  const larger = tropesOf(model).filter((one) => !one.dropped && ((one.level === 'chapter' && one.of === scene.chapter) || (one.level === 'book' && one.of === scene.book)));
  if (!larger.length) return '';
  const lines = larger.map((one) => {
    const before = one.uses.filter((use) => use.accepted && (model.scene(use.scene)?.index ?? 1e9) < scene.index);
    const at = (stage: Stage | null) => [...new Set(before.filter((use) => use.stage === stage).map((use) => use.scene))].join(', ');
    const past = [at('setup') && `set up in ${at('setup')}`, at('build') && `built on in ${at('build')}`, (at('payoff') || at(null)) && `landed in ${at('payoff') || at(null)}`].filter(Boolean).join('; ') || 'nothing of it yet';
    const due = one.due === scene.id ? 'IT HAS TO LAND IN THIS SCENE' : one.due ? `to land by the end of ${one.due}` : typeof one.by === 'number' ? `to land by about ${Math.round(one.by * 100)}% of the book` : 'to land by the end of the book';
    return `- ${one.level === 'book' ? 'The whole book' : 'This chapter'}: ${one.name} [${one.technique}]${one.stance === 'lean' ? ', played straight' : one.stance === 'subvert' || one.inverted ? `, turned over on purpose${one.how ? ` (${one.how})` : ''}` : ''}${one.note ? `: ${one.note}` : ''}. So far: ${past}. ${due}.`;
  });
  return `${lines.join('\n')}\nIf this scene does part of one, connect the passage with uses_technique, technique and stage: setup, build or payoff. Only a payoff, or a use without a stage, lands it.`;
}
