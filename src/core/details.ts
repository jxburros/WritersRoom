import { canonical, continuity, logOf } from './continuity.js';
import { aliasTable, scanText, sceneLinks } from './links.js';
import { MAIN_FRAME, type Model } from './model.js';
import { viewOf } from './narrator.js';
import { formatOf } from './script.js';
import { spoken, wordsOf } from './text.js';
import { compare } from './util.js';

/**
 * What stands in the text and nobody has put on record. A log can only be held
 * against other logs; what its writer left out would pass every check. So the
 * text is read for the things that stories trip over: who does something here,
 * colours of eyes and hair, numbers, ages, wounds, days and hours. This finds
 * words, not meanings. Whatever it brings up is answered in the log, or set
 * aside there, for a second reader to see.
 */

const NUMBER = '(?:\\d[\\d,.]*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|(?:a|one|two|three|four|five|six|seven|eight|nine)\\s+(?:hundred|thousand)(?:\\s+and\\s+[\\w-]+)?)';
const UNIT = 'years?|months?|weeks?|days?|nights?|hours?|minutes?|miles?|leagues?|yards?|feet|foot|inches|paces|crowns?|pounds?|dollars?|shillings?|coins|per cent|percent|stone|children|sons|daughters|brothers|sisters|fingers';
const DETAILS: Array<[string, RegExp]> = [
  ['number', new RegExp(`\\b${NUMBER}[- ](?:more |whole |full |long |good )?(?:${UNIT})\\b`, 'giu')],
  ['age', new RegExp(`\\b(?:aged ${NUMBER}|${NUMBER}[- ]years?[- ]old|(?:was|is|am|turned|be) ${NUMBER}(?=[.,;]))`, 'giu')],
  ['time', new RegExp(`\\b(?:at|till|until|by|past|before|after) (?:half past |a quarter past |a quarter to |ten past |ten to |twenty past |twenty to )?${NUMBER} o'clock\\b|\\bat half past \\w+\\b`, 'giu')],
  ['wound', /\b(?:broke|broken|sprained|dislocated|stitch(?:es|ed)|bled|bleeding|scar(?:red)?|bandaged?|limp(?:ed|ing)?|bruised?|black eye|burn(?:ed|t) (?:his|her|my|their))\b/giu],
];

const PAST = "(?:\\p{L}+ed|came|went|took|gave|got|sat|stood|ran|put|held|threw|drew|rose|fell|left|brought|caught|found|kept|led|laid|made|met|read|rode|shook|shut|spoke|swung|told|woke|wore|wrote|bent|bit|blew|broke|built|cut|drank|drove|ate|flew|grew|hid|hit|hung|let|lit|lost|paid|sang|sent|set|slid|spat|spread|struck|swept|tore|trod|won|wept|grinned|says|comes|goes|takes|gives|gets|sits|stands|runs|puts|holds|walks|turns|looks)";
const DOES_SOMETHING = new RegExp(`^\\s+(?:\\p{L}+ly\\s+|then\\s+|just\\s+|only\\s+)?(?:${PAST}|(?:was|were|is|are)\\s+(?:\\p{L}+ly\\s+)?\\p{L}+ing)(?!\\p{L})`, 'u');
const RATHER_NOT = /^\s+(?:called|named|used|need(?:ed)?)\b/u;

const COLOURS: Record<string, string[]> = {
  blue: ['blue', 'navy', 'azure', 'indigo', 'cobalt'], green: ['green', 'emerald', 'olive'], brown: ['brown', 'chestnut', 'hazel', 'chocolate', 'auburn', 'mousy'], red: ['red', 'ginger', 'scarlet', 'crimson', 'auburn', 'copper'], black: ['black', 'jet', 'raven', 'ebony'],
  blond: ['blond', 'blonde', 'fair', 'golden', 'yellow', 'flaxen', 'straw'], grey: ['grey', 'gray', 'silver', 'white', 'ashen'], orange: ['orange', 'apricot'], violet: ['violet', 'purple', 'lilac', 'mauve'], pink: ['pink', 'rose'], beige: ['beige', 'sand'], turquoise: ['turquoise', 'teal'],
};
const COLOUR = [...new Set(Object.values(COLOURS).flat())].join('|');
const shades = (text: string): Set<string> => new Set(Object.entries(COLOURS).filter(([, words]) => words.some((word) => new RegExp(`\\b${word}\\b`, 'iu').test(text))).map(([name]) => name));
const BODY = new RegExp(`\\b(?:(my|his|her|their|\\p{Lu}\\p{L}+['\u2019]s)\\s+(?:\\p{L}+,?\\s+){0,2}?(${COLOUR})\\s+(hair|eyes|beard|moustache|curls)|(my|his|her|their|\\p{Lu}\\p{L}+['\u2019]s)\\s+(hair|eyes|beard|moustache|curls)\\s+(?:was|were|is|are)\\s+(?:\\p{L}+\\s+)?(${COLOUR}))\\b`, 'giu');

const KNOWS = /\b(I|\p{Lu}\p{Ll}+) (?:suddenly |finally |now |at last )?(?:knew|realised|realized|understood|found out|learned|learnt|discovered)(?: then| now| at last| suddenly)?,? (?:that|who|what|why|where|how)\b/gu;
const PART = 'hands?|fingers?|fingertips?|thumbs?|palms?|wrists?|arms?|elbows?|legs?|knees?|foot|feet|ankles?|eyes?|jaw';
const MADE = /\b(?:brass|iron|steel|wood(?:en)?|ash|oak|glass|silver|gold|tin|porcelain|ivory|hook|missing|lost|gone|amputated|prosthetic|artificial|stump)\b/i;
const FLESH = /\b(?:pink|freckled|tanned|sunburnt|sunburned|soft|warm|sweaty|sweating|nails?|bitten|skin|veins?|bleeding|blister(?:s|ed)?|callus(?:es|ed)?|goose ?flesh|numb|cold|pulse)\b/i;
const FAMILY: Record<string, string> = { hands: 'hand', finger: 'hand', fingers: 'hand', fingertip: 'hand', fingertips: 'hand', thumb: 'hand', thumbs: 'hand', palm: 'hand', palms: 'hand', wrist: 'hand', wrists: 'hand', arms: 'arm', elbow: 'arm', elbows: 'arm', legs: 'leg', knee: 'leg', knees: 'leg', foot: 'leg', feet: 'leg', ankle: 'leg', ankles: 'leg', eyes: 'eye' };
const HANDLES = /\b(?:took|pulled|drew|held|had|carried|produced|fished|brought|lifted|waved|turned|unlocked|opened|put on|wore|was wearing|was holding)\b/i;
const WET = /\b(?:rain(?:ed|ing|y)?|drizzl(?:e|ed|ing)|downpour|puddles?|soaking|snow(?:ed|ing)?|sleet)\b/i;
const DRY = /\b(?:cloudless|blazing|baking|dusty|parched|bone dry|not a cloud|scorching|hot sun|sunshine|sunlit)\b/i;

export interface Detail { scene: string; block: string; quote: string; kind: string; /** For a person or a clash of colours: whom it is about, and what is on record. */ whom?: string; known?: string }

const narrated = (text: string): string => { const chars = Array.from(text); for (const span of spoken(text)) chars.fill('\u0001', span.start - 1 < 0 ? 0 : span.start - 1, Math.min(chars.length, span.end + 1)); return chars.join(''); };
const sentenceAt = (text: string, at: number): string => { const from = Math.max(text.lastIndexOf('. ', at) + 1, text.lastIndexOf('! ', at) + 1, text.lastIndexOf('? ', at) + 1, 0); const end = text.slice(at).search(/[.!?](?:\s|$)/); return text.slice(from, end < 0 ? undefined : at + end + 1).replace(/\u0001+/g, '…').trim(); };

/** Everybody who does something in the narration of a scene, whether or not a passage was connected. */
export function acting(model: Model, scene: string): Map<string, { block: string; quote: string }> {
  return model.memo(`details.acting.${scene}.${model.get(scene)?.data.revision}`, () => {
    const out = new Map<string, { block: string; quote: string }>();
    if (!model.published(scene) || formatOf(model, scene) === 'script') return out;
    for (const block of model.blocks(scene)) {
      if (model.frame(scene, block.frame ?? MAIN_FRAME).mode !== 'present') continue;
      const text = narrated(block.text);
      const chars = Array.from(text);
      for (const hit of scanText(text, aliasTable(model))) {
        const who = hit.candidates[0];
        if (hit.candidates.length !== 1 || hit.common || !who || out.has(who) || model.get(who)?.data.kind !== 'person') continue;
        const after = chars.slice(hit.end).join('');
        if (DOES_SOMETHING.test(after) && !RATHER_NOT.test(after)) out.set(who, { block: block.id, quote: sentenceAt(text, chars.slice(0, hit.start).join('').length).slice(0, 160) });
      }
    }
    return out;
  });
}

const TITLES = 'King|Queen|Prince|Princess|Lord|Lady|Sir|Count|Countess|Captain|Doctor|Dr|Mr|Mrs|Miss|Ms|Father|Mother|Sister|Brother|Uncle|Aunt|Old|Young|Provost|Judge|Colonel|Major|Sergeant';
const STRANGER = new RegExp(`(?<![\\p{L}.])((?:(?:${TITLES})\\s+)+\\p{Lu}\\p{Ll}+(?:\\s+\\p{Lu}\\p{Ll}+)*|\\p{Lu}\\p{Ll}+\\s+\\p{Lu}\\p{Ll}+)(?=[\\s,.;:'\u2019!?])`, 'gu');

/** What a scene says and its log does not. */
export function notLogged(model: Model, scene: string): Detail[] {
  return model.memo(`details.${scene}`, () => {
    const out: Detail[] = [];
    if (!model.published(scene) || formatOf(model, scene) === 'script') return out;
    const log = logOf(model, scene);
    const entries = log?.entries ?? [];
    const aside = log?.asides ?? [];
    const blocks = model.blocks(scene);
    const subjects = new Set(entries.flatMap((one) => [one.subject, ...(one.who ? [one.who] : [])]));
    const linked = new Set(sceneLinks(model, scene).links.filter((link) => link.qualifies && ['present', 'enters', 'exits', 'acts', 'speaks'].includes(link.relation)).map((link) => link.target));
    const { entry, now } = continuity(model);
    const before = entry.get(scene) ?? [];
    for (const [who, one] of acting(model, scene)) {
      if (aside.some((quote) => one.quote.includes(quote) || quote.includes(one.quote))) continue;
      const dead = before.find((stands) => stands.subject === who && ['alive', 'life', 'status', 'state', 'dead', 'death'].includes(stands.about) && /\b(?:dead|died|killed|buried|no)\b/i.test(stands.value));
      if (dead) out.push({ scene, ...one, kind: 'dead', whom: who, known: dead.value });
      else if (!subjects.has(who) && !subjects.has(model.get(who)?.data.parent) && !linked.has(who)) out.push({ scene, ...one, kind: 'person', whom: who });
    }
    const names = new Set(model.all('object').flatMap((one) => [String(one.data.name ?? ''), ...((one.data.aliases ?? []) as Array<{ text: string }>).map((alias) => alias.text)]).map((name) => wordsOf(name).join(' ')).filter(Boolean));
    const known = new Set([...names].flatMap((name) => name.split(' ')));
    const facts = [...before, ...now.values()].filter((one, index, all) => all.indexOf(one) === index);
    const strangers = new Set<string>();
    const narrator = viewOf(model, model.needScene(scene)).focus;
    const family = (id: string): string[] => [id, model.get(id)?.data.parent].filter((one): one is string => Boolean(one));
    const weather: Array<{ block: string; quote: string; wet: boolean }> = [];
    for (const block of blocks) {
      if (model.frame(scene, block.frame ?? MAIN_FRAME).mode !== 'present') continue;
      // A motto over the chapter is not part of what happens.
      if (/^\*[^*]*\*?$/.test(block.text.trim())) continue;
      const text = narrated(block.text);
      const quotes = [...entries.map((one) => one.quote ?? ''), ...aside].filter((quote) => quote && block.text.includes(quote)).map((quote) => ({ from: block.text.indexOf(quote), to: block.text.indexOf(quote) + quote.length, quote }));
      const covered = (from: number, to: number) => quotes.some((one) => one.from < to && from < one.to);
      for (const [kind, pattern] of DETAILS) for (const hit of text.matchAll(pattern)) {
        const phrase = hit[0];
        if (covered(hit.index, hit.index + phrase.length)) continue;
        const words = wordsOf(phrase).join(' ');
        // It is on record already, here or anywhere: then it is said again, and agrees.
        if (facts.some((one) => wordsOf(one.value).join(' ').includes(words))) continue;
        out.push({ scene, block: block.id, kind, quote: sentenceAt(text, hit.index).slice(0, 160) });
      }
      for (const hit of text.matchAll(STRANGER)) {
        // Where a sentence begins, its first word has a capital and is no name.
        const words = wordsOf(hit[1]!).filter((word, index) => !(index === 0 && /^(?:a|an|and|as|at|but|by|for|from|he|her|his|if|in|it|my|no|nor|not|now|of|on|one|only|or|our|she|so|than|that|the|their|then|there|they|this|to|we|what|when|where|while|with|yes|you|your|after|before|both|even|every|poor|dear|good)$/.test(word)));
        if (!words.length) continue;
        const full = words.join(' ');
        const part = words.filter((word) => known.has(word));
        if (strangers.has(full) || covered(hit.index, hit.index + hit[0].length) || [...names].some((name) => ` ${full} `.includes(` ${name} `) && name.split(' ').length > 1 || ` ${name} `.includes(` ${full} `))) continue;
        // Half a name that is known, with another half that is not, is a slip more often than a relative.
        const real = words.filter((word) => !new RegExp(`^(?:${TITLES})$`, 'i').test(word));
        if (part.length && real.length > 1 && real.some((word) => !known.has(word))) { strangers.add(full); out.push({ scene, block: block.id, kind: 'name', quote: sentenceAt(text, hit.index).slice(0, 160), known: hit[1]! }); }
        else if (!part.length && DOES_SOMETHING.test(text.slice(hit.index + hit[0].length))) { strangers.add(full); out.push({ scene, block: block.id, kind: 'stranger', quote: sentenceAt(text, hit.index).slice(0, 160), known: hit[1]! }); }
      }
      for (const hit of text.matchAll(KNOWS)) {
        if (covered(hit.index, hit.index + hit[0].length)) continue;
        const who = hit[1] === 'I' ? narrator : scanText(hit[1]!, aliasTable(model))[0]?.candidates[0] ?? null;
        if (who) out.push({ scene, block: block.id, kind: 'knows', quote: sentenceAt(text, hit.index).slice(0, 160), whom: who });
      }
      for (const [pattern, wet] of [[WET, true], [DRY, false]] as const) { const hit = pattern.exec(text); if (hit && !covered(hit.index, hit.index + hit[0].length)) weather.push({ block: block.id, quote: sentenceAt(text, hit.index).slice(0, 160), wet }); }
      const hits = scanText(text, aliasTable(model)).filter((hit) => hit.candidates.length === 1);
      const chars = Array.from(text);
      const place = (at: number): number => chars.slice(0, at).join('').length;
      for (const hit of hits) {
        const id = hit.candidates[0]!;
        const record = model.get(id);
        const at = place(hit.start);
        const from = Math.max(text.lastIndexOf('. ', at), text.lastIndexOf('! ', at), text.lastIndexOf('? ', at), text.lastIndexOf('\u0001', at)) + 1;
        const sentence = sentenceAt(text, at);
        if (record?.data.tracked === true) {
          // Somebody does something with a thing that, as far as anybody has written down, another has.
          const lead = text.slice(from, at);
          const other = hits.filter((one) => place(one.start) >= from && place(one.start) < at && model.get(one.candidates[0])?.data.kind === 'person').pop();
          const who = /^\s*(?:\w+ ){0,3}?I\b/.test(lead) && !other ? narrator : other?.candidates[0] ?? null;
          const holder = before.find((one) => one.subject === id && one.about === 'with')?.value;
          const mine = entries.some((one) => one.subject === id && one.does !== 'leaves' && ((one.about === 'with' && who !== null && family(who).includes(one.value)) || (one.quote !== undefined && sentence.includes(one.quote)) || one.who === who));
          if (who && holder && !['nobody', 'unknown', 'lost'].includes(holder) && HANDLES.test(lead) && !family(who).includes(holder) && model.get(holder)?.data.parent !== who && !mine && !covered(at, at + 1)) out.push({ scene, block: block.id, kind: 'holds', quote: sentence.slice(0, 160), whom: who, known: `${model.name(holder)} has ${record.data.name}` });
          continue;
        }
        if (record?.data.kind !== 'person') continue;
        const part = new RegExp(`\\b(?:(left|right) )?(${PART})\\b`, 'i').exec(sentence);
        if (!part || !FLESH.test(sentence)) continue;
        const limb = FAMILY[part[2]!.toLowerCase()] ?? part[2]!.toLowerCase();
        const made = facts.find((one) => family(id).includes(one.subject) && new RegExp(`(?:^|_)(?:${part[1] ? `${part[1].toLowerCase()}_` : ''})${limb}`).test(one.about) && MADE.test(one.value));
        if (made && !MADE.test(sentence) && !covered(at, at + 1)) out.push({ scene, block: block.id, kind: 'body', quote: sentence.slice(0, 160), whom: id, known: made.value });
      }
      const table = scanText(text, aliasTable(model)).filter((hit) => hit.candidates.length === 1 && model.get(hit.candidates[0])?.data.kind === 'person').map((hit) => hit.candidates[0]!);
      const only = [...new Set(table)];
      for (const hit of text.matchAll(BODY)) {
        if (covered(hit.index, hit.index + hit[0].length)) continue;
        const whose = (hit[1] ?? hit[4])!;
        const part = (hit[3] ?? hit[5])!.toLowerCase();
        const colour = (hit[2] ?? hit[6])!;
        const who = /^my$/i.test(whose) ? viewOf(model, model.needScene(scene)).focus : /['\u2019]s$/.test(whose) ? scanText(whose.slice(0, -2), aliasTable(model))[0]?.candidates[0] ?? null : only.length === 1 ? only[0]! : null;
        if (!who) continue;
        const slot = part === 'eyes' ? 'eyes' : 'hair';
        const had = facts.filter((one) => one.subject === who && canonical(one.about).includes(slot) && shades(one.value).size);
        const mine = shades(colour);
        if (had.length && !had.some((one) => [...shades(one.value)].some((shade) => mine.has(shade)))) out.push({ scene, block: block.id, kind: 'colour', quote: sentenceAt(text, hit.index).slice(0, 160), whom: who, known: had[0]!.value });
        else if (!had.length) out.push({ scene, block: block.id, kind: 'look', quote: sentenceAt(text, hit.index).slice(0, 160), whom: who });
      }
    }
    const wet = weather.find((one) => one.wet);
    const dry = weather.find((one) => !one.wet);
    if (wet && dry && !entries.some((one) => /weather|rain|sky/.test(one.about) && one.does === 'changes')) out.push({ scene, block: dry.block, kind: 'weather', quote: dry.quote, known: wet.quote });
    return out.sort((a, b) => compare(blocks.findIndex((one) => one.id === a.block), blocks.findIndex((one) => one.id === b.block)));
  });
}

/** What was found, and what to do about it. */
export function sayDetail(model: Model, one: Detail): string {
  const who = model.name(one.whom);
  return one.kind === 'dead' ? `${who} does something here, and is "${one.known}" on record` : one.kind === 'person' ? `${who} does something here, and the log has nothing about them` : one.kind === 'colour' ? `${who} has another colour here than on record ("${one.known}")`
    : one.kind === 'body' ? `${who} has flesh here, and on record "${one.known}"` : one.kind === 'holds' ? `${who} does something with it here, and on record ${one.known}` : one.kind === 'knows' ? `${who} comes to know something here, and it is not on record` : one.kind === 'weather' ? `it is dry here, and wet elsewhere in the scene ("${(one.known ?? '').slice(0, 60)}")`
    : one.kind === 'look' ? `how ${who} looks is said here, and not on record` : one.kind === 'name' ? `nobody on record is called "${one.known}", and somebody has half of that name` : one.kind === 'stranger' ? `"${one.known}" does something here, and is nobody on record` : `a ${one.kind} that is not on record`;
}
