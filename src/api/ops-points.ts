import type { Model } from '../core/model.js';
import { boundWords, CATEGORIES, droughts, gapsOf, PRESETS, scoringOf, storyPoints, suggestionsFor, TOTAL, wornOut, type ScenePoints } from '../core/points.js';
import { RoomError } from '../core/util.js';
import { bool, object, SNAPSHOT, str, type Operation, type View } from './room.js';

/** Points for interest: what each scene has, what it should reach, and what would get it there. */

const seenBy = (model: Model, view: View): Map<string, ScenePoints> => storyPoints(model, view.full ? undefined : (link) => view.link(link));

const row = (model: Model, points: ScenePoints): Record<string, unknown> => ({
  scene: points.scene, title: model.scene(points.scene)?.data.title ?? null, position: Math.round(points.position * 100) / 100, written: points.written, want: points.want, earned: points.earned,
  ...(JSON.stringify(points.earned) === JSON.stringify(points.possible) ? {} : { if_accepted: points.possible }), ...(points.planned ? { planned: points.planned } : {}),
  gaps: gapsOf(points).map((gap) => ({ ...gap, wanted: boundWords(gap) })),
});

/** One scene in full: where its points come from, where it falls short, and what would help. */
export function pointsView(model: Model, view: View, id: string): Record<string, unknown> {
  const all = seenBy(model, view);
  const scene = model.needScene(id);
  const points = all.get(id)!;
  const short = gapsOf(points).filter((gap) => gap.state === 'short').map((gap) => gap.category);
  // Short only in all: any category that the scene is asked for would help.
  const help = short.filter((category) => category !== TOTAL).length ? short : short.length ? Object.keys(points.want) : [];
  return {
    ...row(model, points),
    uses: points.uses.map((use) => ({ technique: use.technique, name: use.name, review: use.review, points: use.points, ...(use.factor < 1 ? { worth: use.factor, why: 'It was used shortly before, so it brings less.' } : {}), ...(use.link ? { link: use.link.id, block: use.link.ranges[0]?.block, quote: use.link.ranges.map((range) => range.quote).join(' … ').slice(0, 160) } : {}), ...(use.note ? { note: use.note } : {}) })),
    ...(points.missing.length ? { planned_not_found: points.missing } : {}), ...(help.length ? { would_help: suggestionsFor(model, all, scene, help) } : {}), worn_out: wornOut(model, all, scene),
  };
}

export const pointsOperations: Operation[] = [
  {
    name: 'get_points',
    description: 'Points for interest: tropes and techniques bring points in categories (tension, mystery, emotion, surprise, momentum, humor, romance, wonder), and each stage of the story has an amount to reach. For a scene: what it should reach, what it has from accepted "uses_technique" connections, what waits for review, the gaps and what would fill them. Without a scene: every scene. For scenes not written yet, their planned techniques are counted, so a plot can be balanced before it is drafted. With catalog: what each technique is worth here.',
    input: object({ scene: str('A scene.'), revision: str('With a scene: as if this draft were its published text.'), book: str('Only this book.'), catalog: bool('Also give the techniques, the curve and the presets.'), snapshot: SNAPSHOT }),
    run: (ctx, input) => {
      let { model } = ctx;
      const scoring = scoringOf(model);
      const catalog = input.catalog === true ? {
        categories: Object.fromEntries(scoring.categories.map((one) => [one, CATEGORIES[one] ?? 'added for this project'])), techniques: [...scoring.techniques.values()], preset: scoring.preset ?? null, curve: scoring.curve, every: scoring.every, repeat: scoring.repeat, severity: scoring.severity, planned_scenes: scoring.scenes ?? null,
        presets: Object.entries(PRESETS).map(([id, preset]) => ({ id, says: preset.says })),
      } : {};
      const off = scoring.on ? {} : { note: 'No targets are set. The author or a coordinator turns them on with put_records: {"type": "project", "scoring": {"preset": "three_act"}}.' };
      if (input.scene) {
        const scene = ctx.need(input.scene, 'scene');
        if (input.revision && scene.data.revision !== input.revision) {
          if (model.revision(input.revision)?.scene !== scene.id) throw new RoomError('not_found', `Scene ${scene.id} has no revision ${input.revision}.`);
          model = ctx.preview([{ op: 'patch', id: scene.id, set: { revision: input.revision } }]);
        }
        return { on: scoring.on, ...pointsView(model, ctx.view, scene.id), ...catalog, ...off, snapshot: ctx.snapshot };
      }
      if (input.book) ctx.need(input.book, 'book');
      const all = seenBy(model, ctx.view);
      const scenes = model.scenes().filter((scene) => ctx.view.text(scene.id) && (!input.book || scene.book === input.book));
      return { on: scoring.on, scenes: scenes.map((scene) => row(model, all.get(scene.id)!)), too_long_without: droughts(model, all).filter((one) => scenes.some((scene) => scene.id === one.scene)), ...catalog, ...off, snapshot: ctx.snapshot };
    },
  },
];
