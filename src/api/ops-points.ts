import type { Model } from '../core/model.js';
import { beatsOf, boundWords, CATEGORIES, droughts, everyFor, expectationsOf, gapsOf, GENRES, scoringOf, SHAPES, shapeFor, storyPoints, suggestionsFor, TOTAL, visionOf, worldKind, wornOut, type BeatState, type ScenePoints } from '../core/points.js';
import { tropesOf } from '../core/tropes.js';
import { page, RoomError } from '../core/util.js';
import { bool, object, PAGING, SNAPSHOT, str, type Operation, type View } from './room.js';

/** Points for interest: what each scene has, what it should reach, and what would get it there. */

const seenBy = (model: Model, view: View): Map<string, ScenePoints> => storyPoints(model, view.full ? undefined : (link) => view.link(link));

const row = (model: Model, points: ScenePoints): Record<string, unknown> => ({
  scene: points.scene, title: model.scene(points.scene)?.data.title ?? null, position: Math.round(points.position * 100) / 100, written: points.written, want: points.want, earned: points.earned,
  ...(JSON.stringify(points.earned) === JSON.stringify(points.possible) ? {} : { if_accepted: points.possible }), ...(points.planned ? { planned: points.planned } : {}),
  gaps: gapsOf(points).map((gap) => ({ ...gap, wanted: boundWords(gap) })),
});

const beatRow = (beat: BeatState): Record<string, unknown> => ({
  id: beat.id, name: beat.name, at: beat.at, about: beat.about, ...(beat.optional ? { optional: true } : {}), book: beat.book, scene: beat.scene, planned: beat.planned, state: beat.state,
  ...(beat.landings.length ? { landings: beat.landings.map((one) => ({ scene: one.scene, link: one.link.id, accepted: one.accepted, quote: one.link.ranges.map((range) => range.quote).join(' … ').slice(0, 160) })) } : {}),
});

/** One scene in full: where its points come from, where it falls short, and what would help. */
export function pointsView(model: Model, view: View, id: string): Record<string, unknown> {
  const all = seenBy(model, view);
  const scene = model.needScene(id);
  const points = all.get(id)!;
  const short = gapsOf(points).filter((gap) => gap.state === 'short').map((gap) => gap.category);
  // Short only in all: any category that the scene is asked for would help.
  const help = short.filter((category) => category !== TOTAL).length ? short : short.length ? Object.keys(points.want) : [];
  const beats = beatsOf(model, view.full ? undefined : (link) => view.link(link)).filter((one) => one.scene === id || one.landings.some((landing) => landing.scene === id));
  return {
    ...row(model, points), ...(scene.data.free === true ? { free: true } : {}), ...(scene.data.intent ? { intent: scene.data.intent } : {}), ...(beats.length ? { beats: beats.map(beatRow) } : {}),
    uses: points.uses.map((use) => ({ technique: use.technique, name: use.name, review: use.review, points: use.points, ...(use.factor < 1 ? { worth: use.factor, why: 'It was used shortly before, so it brings less.' } : {}), ...(use.link ? { link: use.link.id, block: use.link.ranges[0]?.block, quote: use.link.ranges.map((range) => range.quote).join(' … ').slice(0, 160) } : {}), ...(use.note ? { note: use.note } : {}) })),
    ...(points.missing.length ? { planned_not_found: points.missing } : {}), ...(help.length ? { would_help: suggestionsFor(model, all, scene, help) } : {}), worn_out: wornOut(model, all, scene),
  };
}

export const pointsOperations: Operation[] = [
  {
    name: 'get_points',
    description: 'Points for interest: tropes and techniques bring points in categories (tension, mystery, emotion, surprise, momentum, humor, romance, wonder, character, setting, world), and each stage of the story has an amount to reach. For a scene: what it should reach, what it has from accepted "uses_technique" connections, what waits for review, the gaps and what would fill them. Without a scene: every scene. For scenes not written yet, their planned techniques are counted, so a plot can be balanced before it is drafted. It also tells where the beats of the path and the expectations of the genre stand. With catalog: what techniques are worth here; narrow it with find.',
    input: object({ scene: str('A scene.'), revision: str('With a scene: as if this draft were its published text.'), change: str('As it would be after this proposed change. A technique used again soon brings less, so drafts that reach their target one by one may not do so together.'), book: str('Only this book.'), catalog: bool('Also give the techniques and what is set.'), find: str('With catalog: only techniques with these words in the name, the group or what they are, or that bring this category.'), ...PAGING, snapshot: SNAPSHOT }),
    run: (ctx, input) => {
      let model = input.change ? ctx.after(input.change) : ctx.model;
      const scoring = scoringOf(model);
      const wanted = String(input.find ?? '').toLowerCase().trim();
      const vision = visionOf(model);
      const listed = [...scoring.techniques.values()].filter((one) => !wanted || one.points[wanted] !== undefined || [one.id, one.name, one.about, one.group ?? ''].some((text) => text.toLowerCase().includes(wanted)));
      const paged = page(listed, input.cursor, input.limit ?? 100, 1000);
      const catalog = input.catalog === true ? {
        categories: Object.fromEntries(scoring.categories.map((one) => [one, CATEGORIES[one] ?? 'added for this project'])), techniques: paged.items.map((one) => ({ ...one, ...(vision.avoid.includes(one.id) ? { avoid: true } : vision.favor.includes(one.id) ? { favor: true } : {}) })), techniques_total: paged.total, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}),
        settings: { preset: scoring.preset ?? null, adjusted: scoring.adjusted, curve: scoring.curve, beats: scoring.beats, path: scoring.path, genres: scoring.genres, every: scoring.every, repeat: scoring.repeat, severity: scoring.severity, scenes: scoring.scenes ?? null, demand: scoring.demand, ground: scoring.ground, world: worldKind(model) },
      } : {};
      const off = scoring.on ? {} : { note: 'No targets are set. The author or a coordinator turns them on with put_records: {"type": "project", "scoring": {"preset": "three_act"}}. get_shapes lists the shapes.' };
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
      const inBook = (book: string | null) => !input.book || book === input.book;
      const counts = new Map<string, number>();
      for (const scene of scenes) for (const use of all.get(scene.id)!.uses) if (use.link) counts.set(use.technique, (counts.get(use.technique) ?? 0) + 1);
      const uses = [...counts.values()].reduce((sum, count) => sum + count, 0);
      const books = [...new Set(scenes.map((scene) => scene.book))];
      return {
        on: scoring.on, shapes: books.map((book) => ({ book, name: shapeFor(model, book).name, every: everyFor(model, book) })), scenes: scenes.map((scene) => row(model, all.get(scene.id)!)),
        tropes: tropesOf(model).filter((one) => (one.level !== 'scene' || ctx.view.text(one.of)) && (!input.book || model.get(one.of)?.data.book === input.book || one.of === input.book || model.scene(one.of)?.book === input.book)).map((one) => ({ level: one.level, of: one.of, technique: one.technique, name: one.name, state: one.dropped ? 'dropped' : one.state, ...(one.note ? { note: one.note } : {}), ...(one.dropped ? { why: one.dropped } : {}), ...(one.asked ? { asked: one.asked } : {}), ...(one.inverted ? { inverted: true } : {}), due: one.due, uses: one.uses.filter((use) => ctx.view.link(use.link)).map((use) => ({ scene: use.scene, stage: use.stage, accepted: use.accepted, link: use.link.id, quote: use.link.ranges.map((range) => range.quote).join(' … ').slice(0, 160) })) })),
        beats: scoring.on ? beatsOf(model, ctx.view.full ? undefined : (link) => ctx.view.link(link)).filter((one) => inBook(one.book) && (!one.scene || ctx.view.text(one.scene))).map(beatRow) : [],
        expectations: expectationsOf(model, all).filter((one) => inBook(one.book)).map(({ any, ...one }) => ({ ...one, any_of: any })),
        variety: { uses, different: counts.size, most_used: [...counts].filter(([, count]) => count > 2).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([technique, count]) => ({ technique, count })) }, too_long_without: droughts(model, all).filter((one) => scenes.some((scene) => scene.id === one.scene)), ...catalog, ...off, snapshot: ctx.snapshot,
      };
    },
  },
  {
    name: 'get_shapes',
    description: 'The library of story shapes, the paths inside them (beat sheets, common plots, genre storylines, newer forms) and what readers of each genre expect. Without arguments: all by name. With shape: one in full, with its beats and what it asks for along the way, to use as it is or as a template. With genre: its expectations.',
    input: object({ shape: str('A shape or path.'), genre: str('A genre.'), of: str('Only the paths of this shape.'), find: str('Only those with these words.') }),
    run: (_ctx, input) => {
      if (input.shape) {
        const shape = SHAPES.get(String(input.shape));
        if (!shape) throw new RoomError('not_found', `There is no shape "${String(input.shape).slice(0, 40)}".`);
        return { shape, ...(shape.of ? {} : { paths: [...SHAPES.values()].filter((one) => one.of === shape.id).map(({ id, name, says }) => ({ id, name, says })) }) };
      }
      if (input.genre) {
        const genre = GENRES.find((one) => one.id === input.genre);
        if (!genre) throw new RoomError('not_found', `There is no genre "${String(input.genre).slice(0, 40)}".`);
        return { genre };
      }
      const words = String(input.find ?? '').toLowerCase().trim();
      const fits = (one: { id: string; name: string; says: string }) => !words || `${one.id} ${one.name} ${one.says}`.toLowerCase().includes(words);
      return {
        shapes: [...SHAPES.values()].filter((one) => (!input.of || one.of === input.of || one.id === input.of) && fits(one)).map(({ id, name, says, of, beats }) => ({ id, name, says, ...(of ? { of } : {}), beats: beats.length })),
        genres: input.of ? [] : GENRES.filter(fits).map(({ id, name, says }) => ({ id, name, says })),
      };
    },
  },
];
