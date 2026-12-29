import { MAIN_FRAME, type Model } from '../model.js';
import { formatOf } from '../script.js';
import { spoken, wordCount, wordsOf } from '../text.js';

/**
 * Habits of the prose. No one of these is wrong: a scene may end on three
 * words, and somebody may raise an eyebrow. A book in which every scene ends so
 * is written by a hand that has stopped choosing. What can be counted is
 * counted across the scenes; what it does to a reader is for a reader to say.
 */

export interface Spot { scene: string; block: string; quote: string }
export interface Habit { id: string; says: string; spots: Spot[]; /** Of how many. */ of: number; loud: boolean }

/** Said so often that nobody sees it any more. */
const WORN: RegExp[] = [
  /let out (?:a|the) breath (?:\w+ ){0,3}(?:hadn't|had not|didn't|did not|not) (?:\w+ ){0,3}(?:realized|realised|known?|been)/i, /a breath (?:he|she|they|I) (?:hadn't|had not|didn't|did not) (?:realised|realized|know|known)/i, /shivers? (?:ran|went|raced|shot) (?:up|down) (?:my|his|her|their) spine/i,
  /time (?:seemed to )?(?:stood still|slowed|stopped)/i, /(?:my|his|her|their) heart (?:skipped a beat|hammered|pounded|raced) (?:in|against)?/i, /blood ran cold/i, /(?:deafening|heavy|pregnant) silence/i, /silence (?:stretched|hung) (?:between|heavy|in the air)/i, /eyes (?:sparkled|twinkled|danced) with/i,
  /(?:the )?weight of the world/i, /(?:sent|sending) shivers/i, /at the end of the day/i, /little did (?:he|she|they|I|we) know/i, /a (?:mix|mixture) of \w+ and \w+ (?:crossed|washed|flickered)/i, /(?:couldn't|could not) help but/i, /a testament to/i, /(?:the )?air (?:was )?thick with/i, /something shifted (?:in|between)/i,
  /(?:unshed|single) tears?/i, /(?:orbs|velvet voice|chiselled jaw|chiseled jaw)\b/i, /steeled (?:my|his|her|their)sel(?:f|ves)/i, /for the first time in (?:a long time|forever|what felt like)/i, /(?:ghost|hint) of a smile/i, /smile (?:that )?(?:didn't|did not) (?:quite )?reach (?:his|her|their|my) eyes/i, /knuckles (?:turned|went|were|gone) white/i,
];
/** The body doing what bodies do when a writer needs a beat. */
const STOCK: Array<[string, RegExp]> = [
  ['an eyebrow goes up', /\b(?:raised|lifted|arched|cocked|quirked) (?:an|one|his|her|my|their) (?:eye)?brows?\b/gi], ['somebody nods', /\bnodded\b/gi], ['somebody shrugs', /\bshrug(?:s|ged)?\b/gi], ['somebody sighs', /\bsigh(?:s|ed)\b/gi], ['somebody grins or smirks', /\b(?:grinn|smirk)ed\b/gi], ['a jaw is clenched', /\b(?:jaw|teeth) (?:clench|tighten|set)|clenched (?:his|her|my|their) (?:jaw|teeth|fists?)/gi],
  ['eyes roll or narrow', /\b(?:rolled|narrowed) (?:his|her|my|their) eyes|eyes narrowed\b/gi], ['nobody says anything', /\b(?:nobody|no one) (?:said|spoke)\b|\bsaid nothing\b|\b(?:didn't|did not) say anything\b/gi], ['somebody or something "stopped"', /\bstopped\b/gi], ['a mouth opens, works or tightens', /\bmouth (?:\w+ )?(?:open|work|tighten|twitch|moved|came undone)\w*/gi], ['somebody swallows', /\bswallowed\b/gi], ['a breath is taken', /\b(?:took|drew|let out) (?:a|another) (?:\w+ )?breath\b/gi],
];
const FRAMES: Array<[string, RegExp]> = [
  ['"as you would" and "the way you would"', /\b(?:as|the way|like) you(?:'d|\u2019d| would| might)\b/gi], ['"like a man who"', /\blike (?:a|an) (?:\w+ )?(?:man|woman|person|child|boy|girl|dog|horse|cat) (?:who|that|with)\b/gi], ['"as if" and "as though"', /\bas (?:if|though)\b/gi], ['"it was not X, it was Y"', /\b(?:it|this|that) (?:wasn't|wasn\u2019t|was not|isn't|isn\u2019t|is not) [^.;:!?]{2,50}[,;.] (?:it|this|that) (?:was|is)\b/gi], ['"something like"', /\bsomething (?:like|close to|akin to|between)\b/gi],
];
const HEDGES = /\b(?:very|rather|quite|really|perfectly|extremely|tremendously|somewhat|slightly|a little|a bit|almost|just)\b/gi;

export function narratedText(text: string): string { const chars = Array.from(text); for (const span of spoken(text)) chars.fill(' ', span.start, span.end); return chars.join(''); }
const around = (text: string, at: number): string => { const from = Math.max(0, text.lastIndexOf('. ', at) + 1); const end = text.slice(at).search(/[.!?](?:\s|$)/); return text.slice(from, end < 0 ? undefined : at + end + 1).trim().slice(0, 160); };
const sentences = (text: string): string[] => text.split(/(?<=[.!?\u2026]["\u201d\u2019'*]?)\s+/).filter((one) => wordCount(one) > 0);

const COMMON = new Set('the and was were had has have his her hers its their they them that this with for from not but you your out who what when where which there then than one all any into over could would did does she him are been said about'.split(' '));

interface Told { scene: string; blocks: Array<{ id: string; text: string; told: string }>; words: number }
const told = (model: Model): Told[] => model.memo('habits.told', () => model.scenes().filter((scene) => model.published(scene.id) && formatOf(model, scene.id) !== 'script').map((scene) => {
  const blocks = model.blocks(scene.id).filter((block) => (block.frame ?? MAIN_FRAME) !== 'epigraph').map((block) => ({ id: block.id, text: block.text, told: narratedText(block.text) }));
  return { scene: scene.id, blocks, words: blocks.reduce((sum, block) => sum + wordCount(block.told), 0) };
}));

/** What is wrong wherever it stands: a word twice, and phrases worn through. */
export function slipsOfProse(model: Model): Array<Spot & { kind: 'twice' | 'worn' | 'echo'; what: string }> {
  return model.memo('habits.slips', () => told(model).flatMap(({ scene, blocks }) => blocks.flatMap((block) => {
    const out: Array<Spot & { kind: 'twice' | 'worn' | 'echo'; what: string }> = [];
    for (const hit of block.told.matchAll(/(?<![\p{L}'\u2019])(\p{L}+)\s+\1(?![\p{L}'\u2019])/giu)) if (!/^(?:had|that|very|no|so|now|there|many|far|never|on and|more|again|up|down|round|well)$/i.test(hit[1]!)) out.push({ scene, block: block.id, quote: around(block.text, hit.index), kind: 'twice', what: hit[0] });
    for (const pattern of WORN) { const hit = pattern.exec(block.told); if (!hit || out.some((one) => one.kind === 'worn' && (one.what.includes(hit[0].trim()) || hit[0].includes(one.what)))) continue; out.push({ scene, block: block.id, quote: around(block.text, hit.index), kind: 'worn', what: hit[0].trim() }); }
    const words = wordsOf(block.told);
    const counted = new Map<string, number>();
    for (let at = 0; at + 3 <= words.length; at += 1) { const three = words.slice(at, at + 3).join(' '); counted.set(three, (counted.get(three) ?? 0) + 1); }
    const again = [...counted].filter(([three, count]) => count >= (words.length < 90 ? 3 : 5) && !/^(?:(?:the|a|an|of|to|in|on|and|it|was|he|she|i|they|that|had|his|her|my|at|as|with|for)\s?){3}$/.test(three)).sort((a, b) => b[1] - a[1])[0];
    if (again) out.push({ scene, block: block.id, quote: block.text.slice(0, 160), kind: 'echo', what: again[0] });
    else if (words.length < 70) {
      const single = new Map<string, number>();
      for (const word of words) if (word.length > 2 && !word.includes("'") && !COMMON.has(word)) single.set(word, (single.get(word) ?? 0) + 1);
      const loud = [...single].filter(([, count]) => count >= 4).sort((a, b) => b[1] - a[1])[0];
      if (loud) out.push({ scene, block: block.id, quote: block.text.slice(0, 160), kind: 'echo', what: loud[0] });
    }
    return out;
  })));
}

/** Long sentences of the narration that stand in the book twice. */
export function saidTwice(model: Model): Array<Spot & { before: Spot }> {
  return model.memo('habits.twice', () => {
    const seen = new Map<string, Spot>();
    return told(model).flatMap(({ scene, blocks }) => blocks.flatMap((block) => sentences(block.told).flatMap((one) => {
      const words = wordsOf(one);
      if (words.length < 9) return [];
      const key = words.join(' ');
      const spot = { scene, block: block.id, quote: one.trim().slice(0, 160) };
      const before = seen.get(key);
      if (!before) { seen.set(key, spot); return []; }
      return [{ ...spot, before }];
    })));
  });
}

/** In a sentence. */
export const sayHabit = (one: Habit): string => (one.of > 2000 ? `${one.says.replace('{n}', `${one.spots.length} times in ${Math.round(one.of / 1000)},000 words`)}.` : `${one.spots.length} of ${one.of} ${one.says}.`);

/** What the book does again and again. */
export function habits(model: Model): Habit[] {
  return model.memo('habits.all', () => {
    const all = told(model).filter((one) => one.words > 0);
    const words = all.reduce((sum, one) => sum + one.words, 0);
    const out: Habit[] = [];
    // Of a handful of scenes, nothing is a habit.
    if (all.length < 5) return out;
    const lastOf = (one: Told): { spot: Spot; count: number; speech: boolean } => { const block = one.blocks[one.blocks.length - 1]!; const line = sentences(block.text).pop() ?? block.text; return { spot: { scene: one.scene, block: block.id, quote: line.trim().slice(0, 160) }, count: wordCount(line), speech: /["\u201d\u2019]\s*$/.test(block.text) }; };
    const ends = all.map(lastOf);
    const short = ends.filter((one) => one.count <= 9);
    out.push({ id: 'short_endings', says: 'scenes end on a sentence of nine words or fewer', spots: short.map((one) => one.spot), of: all.length, loud: short.length >= 5 && short.length / all.length > 0.6 });
    const speech = ends.filter((one) => one.speech);
    out.push({ id: 'spoken_endings', says: 'scenes end on somebody\'s line', spots: speech.map((one) => one.spot), of: all.length, loud: speech.length >= 5 && speech.length / all.length > 0.6 });
    const first = all.map((one) => ({ scene: one.scene, block: one.blocks[0]!, })).map(({ scene, block }) => ({ scene, block: block.id, quote: (sentences(block.text)[0] ?? '').slice(0, 160), kind: /^["\u201c]/.test(block.text) ? 'a line of speech' : /^(?:the|a|it was|there was)\b.*\b(?:rain|sun|sky|wind|morning|evening|night|dawn|snow|weather)\b/i.test(sentences(block.text)[0] ?? '') ? 'the weather or the hour' : /\b(?:woke|awoke|waking)\b/i.test(sentences(block.text)[0] ?? '') ? 'waking up' : null }));
    for (const kind of ['a line of speech', 'the weather or the hour', 'waking up']) { const mine = first.filter((one) => one.kind === kind); out.push({ id: `opens_${kind.replace(/\W+/g, '_')}`, says: `scenes open with ${kind}`, spots: mine.map(({ kind: _kind, ...spot }) => spot), of: all.length, loud: mine.length >= 4 && mine.length / all.length > 0.4 }); }
    const count = (pattern: RegExp): Spot[] => all.flatMap((one) => one.blocks.flatMap((block) => [...block.told.matchAll(pattern)].map((hit) => ({ scene: one.scene, block: block.id, quote: around(block.text, hit.index) }))));
    for (const [name, pattern] of STOCK) { const spots = count(pattern); out.push({ id: `stock_${name.replace(/\W+/g, '_')}`, says: `In the narration, {n}, ${name}`, spots, of: words, loud: spots.length >= 6 && (spots.length * 10_000) / words > 6 }); }
    for (const [name, pattern] of FRAMES) { const spots = count(pattern); out.push({ id: `frame_${name.replace(/\W+/g, '_').replace(/^_|_$/g, '')}`, says: `Comparisons and turns are built with ${name} {n}`, spots, of: words, loud: spots.length >= 6 && (spots.length * 10_000) / words > 7 }); }
    const hedges = count(HEDGES);
    out.push({ id: 'hedges', says: 'A word such as very, rather, quite or almost comes {n}', spots: hedges, of: words, loud: hedges.length >= 20 && (hedges.length * 1000) / words > 9 });
    const starts = new Map<string, Spot[]>();
    let total = 0;
    for (const one of all) for (const block of one.blocks) for (const line of sentences(block.told)) { const two = wordsOf(line).slice(0, 2).join(' '); if (!two.includes(' ')) continue; total += 1; starts.set(two, [...(starts.get(two) ?? []), { scene: one.scene, block: block.id, quote: line.trim().slice(0, 120) }]); }
    for (const [two, spots] of [...starts].sort((a, b) => b[1].length - a[1].length).slice(0, 3)) out.push({ id: `starts_${two.replace(/\W+/g, '_')}`, says: `sentences of the narration begin with "${two}"`, spots, of: total, loud: spots.length >= 12 && spots.length / total > 0.05 });
    return out.filter((one) => one.spots.length);
  });
}
