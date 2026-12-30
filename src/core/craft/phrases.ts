/**
 * Phrases that AI models fall back on. Read once, they pass; read in every
 * chapter, they are the sound of a book nobody chose the words of. Like the
 * banned names, they are not a matter of style: no agent may use one, in the
 * narration or in somebody's mouth, unless a person on the project asked for
 * that very phrase (vision.phrases), or allowed it in one place with an
 * exception of kind "phrase".
 *
 * Each pattern is narrow on purpose. It should find the stock phrase and not
 * the ordinary words it is made of.
 */

export interface BannedPhrase { id: string; example: string; pattern: RegExp }

const P = (id: string, example: string, pattern: RegExp): BannedPhrase => ({ id, example, pattern });

export const BANNED_PHRASES: BannedPhrase[] = [
  P('breath_not_knowing', 'let out a breath she didn\'t know she was holding', /let out (?:a|the) breath (?:\w+ ){0,3}(?:hadn't|had not|didn't|did not|not) (?:\w+ ){0,3}(?:realized|realised|known?|been)|a breath (?:he|she|they|I|we) (?:hadn't|had not|didn't|did not) (?:realised|realized|know|known)/i),
  P('shiver_spine', 'a shiver ran down her spine', /shivers? (?:ran|went|raced|shot|crept|danced) (?:up|down) (?:my|his|her|their|your|the) spine|(?:sent|sending) shivers/i),
  P('time_stood_still', 'time stood still', /time (?:seemed to )?(?:stood still|slowed to a crawl|stopped)/i),
  P('heart_skipped', 'her heart skipped a beat', /(?:my|his|her|their) heart (?:skipped a beat|hammered against|pounded against|raced in)/i),
  P('blood_ran_cold', 'his blood ran cold', /blood ran cold/i),
  P('silence_heavy', 'a heavy silence', /(?:deafening|pregnant) silence|silence (?:stretched|hung) (?:between|heavy|in the air)/i),
  P('eyes_sparkled', 'eyes sparkling with mischief', /eyes (?:sparkl|twinkl|danc|glint)(?:ed|ing) with (?:mischief|amusement|humou?r|delight)/i),
  P('weight_of_world', 'the weight of the world', /(?:the )?weight of the world/i),
  P('little_did', 'little did she know', /little did (?:he|she|they|I|we) know/i),
  P('mix_of', 'a mixture of fear and relief crossed her face', /a (?:mix|mixture) of \w+ and \w+ (?:crossed|washed|flickered|flashed)/i),
  P('couldnt_help_but', 'couldn\'t help but smile', /(?:couldn't|could not|can't|cannot) help but/i),
  P('testament_to', 'a testament to', /\ba testament to\b/i),
  P('air_thick_with', 'the air was thick with', /(?:the )?air (?:was |grew |hung )?(?:thick|heavy) with/i),
  P('something_shifted', 'something shifted between them', /something shifted (?:in|between|inside)/i),
  P('unshed_tears', 'unshed tears', /\bunshed tears?\b/i),
  P('orbs', 'her emerald orbs', /\b(?:emerald|sapphire|azure|chocolate|hazel|blue|green|brown) orbs\b|\bvelvet(?:y)? voice\b|\bchis(?:el)?led jaw\b/i),
  P('steeled', 'she steeled herself', /steeled (?:my|his|her|their)sel(?:f|ves)/i),
  P('ghost_of_smile', 'the ghost of a smile', /(?:ghost|hint|whisper) of a smile/i),
  P('smile_eyes', 'a smile that didn\'t reach his eyes', /smile (?:that )?(?:didn't|did not|never) (?:quite )?reach(?:ed)? (?:his|her|their|my) eyes/i),
  P('knuckles_white', 'his knuckles turned white', /knuckles (?:turned|went|were|gone|whitened) white|white-knuckled/i),
  P('delve', 'to delve into', /\bdelv(?:e|ed|es|ing) (?:into|deeper)\b/i),
  P('tapestry', 'a rich tapestry of', /\b(?:rich |vibrant |intricate )?tapestry of\b/i),
  P('symphony_of', 'a symphony of smells', /\ba symphony of\b/i),
  P('dance_of', 'an intricate dance of', /\b(?:intricate|delicate|elaborate) dance of\b/i),
  P('beacon_of', 'a beacon of hope', /\ba beacon of (?:hope|light|calm)\b/i),
  P('barely_whisper', 'her voice barely above a whisper', /(?:voice )?barely (?:above|more than) a whisper/i),
  P('breath_hitched', 'her breath hitched', /breath (?:hitched|caught in (?:my|his|her|their) throat)/i),
  P('wave_washed', 'a wave of relief washed over him', /a wave of \w+ (?:washed|crashed|swept) over/i),
  P('electricity_air', 'electricity crackled in the air', /(?:electricity|tension) (?:crackled|hummed|sparked) (?:in|through|between)/i),
  P('palpable', 'the tension was palpable', /\b(?:tension|silence|fear|excitement) (?:was|grew) palpable\b|\bpalpable (?:tension|silence|fear)\b/i),
  P('stark_reminder', 'a stark reminder', /\ba stark reminder\b/i),
  P('unspoken_understanding', 'an unspoken understanding passed between them', /\bunspoken (?:understanding|agreement|promise) (?:passed )?between\b/i),
  P('mind_raced', 'her mind raced', /(?:my|his|her|their) mind (?:raced|reeled|whirled)\b/i),
  P('in_that_moment', 'in that moment, she knew', /\bin that moment,? (?:I|he|she|they|we) (?:knew|realized|realised|understood)\b/i),
  P('end_of_day', 'at the end of the day', /\bat the end of the day\b/i),
  P('for_the_first_time', 'for the first time in what felt like forever', /for the first time in (?:a long time|forever|what felt like|ages)/i),
  P('released_breath', 'released a breath', /\breleased a (?:shaky |long |slow )?breath\b/i),
];

export interface PhraseHit { phrase: BannedPhrase; block: string; start: number; end: number; text: string }

/** The banned phrases in some paragraphs, each with where it stands. */
export function phrasesIn(blocks: Array<{ id: string; text: string }>): PhraseHit[] {
  const out: PhraseHit[] = [];
  for (const block of blocks) for (const phrase of BANNED_PHRASES) {
    const pattern = new RegExp(phrase.pattern.source, phrase.pattern.flags.includes('g') ? phrase.pattern.flags : `${phrase.pattern.flags}g`);
    for (const hit of block.text.matchAll(pattern)) out.push({ phrase, block: block.id, start: hit.index, end: hit.index + hit[0].length, text: hit[0] });
  }
  return out;
}

/** Whether something a person asked for names this phrase: its id, its example, or the words found. */
export const phraseAsked = (asked: string[], hit: { phrase: BannedPhrase; text: string }): boolean => asked.some((one) => {
  const key = one.trim().toLowerCase();
  return key === hit.phrase.id || key === hit.phrase.example.toLowerCase() || key === hit.text.trim().toLowerCase();
});
