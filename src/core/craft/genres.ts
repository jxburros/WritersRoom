import { points, slugOf } from './notation.js';

/**
 * What readers of a genre come for. An expectation is met by any one of a few
 * techniques, by a certain point in the book. An author may mean to break one;
 * then it is said, and nobody mends it for them.
 */
/** `from`: what belongs to the end is not met by something early on. */
export interface Expectation { id: string; name: string; any: string[]; by: number; from: number }
export interface Genre { id: string; name: string; says: string; expects: Expectation[]; every: Record<string, number> }

/** "what is expected 25: any, of, these". The number is how far into the book, in percent. */
const G = (id: string, name: string, says: string, every: string, expects: string): Genre => ({
  id, name, says, every: points(every), expects: expects.trim().split('\n').map((line) => {
    const found = /^\s*(.+?)\s+(\d+):\s*(.+)$/.exec(line)!;
    return { id: slugOf(found[1]!), name: found[1]!, by: Number(found[2]) / 100, from: Number(found[2]) >= 80 ? (Number(found[2]) - 40) / 100 : 0, any: found[3]!.split(',').map((one) => one.trim()) };
  }),
});

export const GENRES: Genre[] = [
  G('romance', 'Romance', 'The love story is the story, and it ends well', 'R2 E3', `The meeting 20: meet_cute, enemies_to_lovers, second_chance, friends_to_lovers, fake_relationship, marriage_of_convenience
What keeps them apart 40: forbidden_love, love_triangle, enemies_to_lovers, wound_revealed, kept_secret, rivalry
It might work 60: almost_kiss, first_kiss, seen_by_the_other, touch
It is over 88: dark_moment, broken_promise, betrayal
Love is proved 96: grand_gesture, declaration, sacrifice
Together at the end 100: happily_ever_after, happy_for_now`),
  G('romantasy', 'Romantasy', 'A love story and a world at stake, each driving the other', 'R3 W3 T4', `A dangerous attraction 25: enemies_to_lovers, forbidden_love, fated_mates, forced_proximity
A world worth entering 25: threshold, world_reveal, sense_of_wonder
Power awakens 50: power_unleashed, magic_has_a_price, chosen_one
Love against duty 75: hard_choice, double_bind, betrayal, sacrifice
A love that changes the war 95: rescue_each_other, declaration, sacrifice`),
  G('romcom', 'Romantic comedy', 'Two people, one happy ending and a great many mistakes', 'H2 R2', `A memorable meeting 15: meet_cute, misunderstanding, fake_relationship
A sparring match 40: banter, grumpy_sunshine, odd_couple
The lie gets bigger 60: comic_escalation, farce, disguise, misunderstanding
It all comes out 85: reveal, public_humiliation, dark_moment
The gesture 97: grand_gesture, declaration
Together at the end 100: happily_ever_after, happy_for_now`),
  G('mystery', 'Mystery', 'A fair puzzle, honestly solved', 'M2 S6', `The crime 15: the_body, missing_person, locked_room, strange_inheritance
Clues in plain sight 40: planted_clue, cipher, found_document
Somebody else looks guilty 65: red_herring, false_solution, alibi_breaks
A known fact turns over 85: clue_reinterpreted, perspective_flip
The answer 97: detectives_deduction, reveal, recognition`),
  G('cozy_mystery', 'Cozy mystery', 'A murder among people it is a pleasure to spend time with', 'C2 M2 H4', `A place to love 15: cozy_detail, shared_meal, festival, community_rallies
A body, politely 20: the_body, missing_person
Gossip as evidence 50: conflicting_accounts, planted_clue, red_herring
The sleuth in danger 88: trapped, narrow_escape, confrontation
The village put right 100: shared_meal, reconciliation, detectives_deduction, small_kindness`),
  G('crime', 'Crime and noir', 'What people do for money, love and fear, and what it costs', 'T2 I4', `The job or the case 15: the_body, blackmail, macguffin, inciting_incident
A line is crossed 45: corruption, antihero_line, temptation
Nobody is clean 70: double_cross, betrayal, moral_ambiguity, conspiracy
The bill 97: pyrrhic_victory, sudden_death, irony_of_fate, trial`),
  G('thriller', 'Thriller', 'Somebody must be stopped, and time is short', 'T2 P2 S4', `The threat 12: inciting_incident, ticking_clock, hostage, unseen_threat
It gets personal 45: raised_stakes, hostage, secret_kinship
Nobody to trust 60: mole, betrayal, conspiracy, double_cross
A race at the end 95: ticking_clock, race, chase, standoff
Hero against enemy 97: confrontation, climax, fight`),
  G('psychological_thriller', 'Psychological thriller', 'The most dangerous place is the mind, or the marriage', 'T2 M2 D3', `Something is off 15: wrongness, kept_secret, hidden_identity
A teller to doubt 40: unreliable_narrator, sanity_doubted, conflicting_accounts, amnesia
The floor gives way 75: plot_twist, perspective_flip, mask_slips
One more turn 100: it_is_not_over, plot_twist, open_ending`),
  G('horror', 'Horror', 'Fear, built with care and paid in full', 'D2 T3', `Ordinary life, slightly wrong 15: wrongness, warning_ignored, folk_ritual
Cut off 40: isolation, trapped, disbelieved
It comes closer 60: unseen_threat, haunting, picked_off, safe_place_breached
Face to face 92: monster_shown, last_one_standing, confrontation, sacrifice
It leaves a mark 100: it_is_not_over, pyrrhic_victory, grief, cosmic_indifference`),
  G('gothic', 'Gothic', 'A house, a secret and a past that will not lie down', 'D3 M2 R5', `The house 15: impossible_place, isolation, strange_inheritance
A secret behind a door 40: kept_secret, haunting, hidden_identity
Desire and danger 65: forbidden_love, temptation, slow_burn
The past comes out 90: reveal, secret_kinship, confession
The house falls 100: climax, transformation, loss`),
  G('fantasy', 'Fantasy', 'Another world, with rules and a reckoning', 'W2 T4', `The door opens 20: threshold, world_reveal, sense_of_wonder, legendary_object
A price for power 50: magic_has_a_price, training, power_unleashed
Company on the road 50: team_assembles, found_family, loyal_companion
A darkness with a face 70: villain_has_a_point, confrontation, setback
What had to be given 97: sacrifice, hard_choice, magic_has_a_price`),
  G('cozy_fantasy', 'Cozy fantasy', 'Low stakes, warm rooms and a little magic', 'C1 W3 H4', `A new start 15: threshold, home_made, strange_inheritance, refusal
A place made with care 40: craft_and_care, cozy_detail, home_made
Odd people become friends 60: found_family, shared_meal, odd_couple
Trouble of the right size 85: setback, friendship_tested, broken_promise
Everybody comes 97: community_rallies, festival, shared_meal`),
  G('progression_fantasy', 'Progression fantasy and LitRPG', 'Getting stronger, step by step, by rules the reader can follow', 'P2 W3 T3', `The rules 12: system_message, world_reveal, threshold
From the bottom 20: underdog, public_humiliation, setback
A step up 35: level_up, training, power_unleashed
Clever use of the rules 60: rules_exploited, competence
A stronger enemy 85: raised_stakes, rivalry, confrontation
The next height 100: level_up, world_reveal, cliffhanger`),
  G('science_fiction', 'Science fiction', 'One thing is different, and it matters to people', 'W2 I3', `What is different 15: invention, world_reveal, first_contact, alternate_history, artificial_mind
What it does to people 50: strange_custom, moral_dilemma, class_or_power_seen, other_self
The discovery 80: reveal, plot_twist, lost_civilization, rules_exploited
A question left open 100: question_unanswered, epiphany, open_ending, cosmic_indifference`),
  G('dystopian', 'Dystopian', 'A world arranged against people, and somebody who sees it', 'T2 I3 D4', `The rules everybody obeys 12: social_pressure, strange_custom, class_or_power_seen
A crack 30: forbidden_knowledge, mask_slips, disbelieved
Others who know 50: unexpected_ally, team_assembles, found_family
The price of defiance 85: loss, betrayal, sacrifice
Something changes, or does not 100: transformation, pyrrhic_victory, open_ending`),
  G('adventure', 'Adventure', 'Go there, get it, come back, if you can', 'P2 T3 W4', `The invitation 12: inciting_incident, map_and_journey, macguffin
Out of one scrape 35: narrow_escape, chase, trapped
A place nobody has been 65: lost_civilization, impossible_place, sense_of_wonder
The rival arrives 80: rivalry, double_cross, standoff
Home with the story 100: homecoming, payoff, legacy`),
  G('historical', 'Historical', 'Another time from the inside', 'I3 E3', `A time one can smell 12: telling_detail, strange_custom, cozy_detail
What was allowed then 40: social_pressure, class_or_power_seen, forbidden_love
History at the door 70: raised_stakes, loss, hard_choice, inciting_incident
What was handed on 100: legacy, memento, bittersweet`),
  G('literary', 'Literary', 'How it is told is part of what it says', 'I2 E3', `A voice 8: telling_detail, stream_of_thought, direct_address, hook
What somebody will not look at 45: want_against_need, wound_revealed, unreliable_narrator, silence_speaks
A pattern shows 75: motif_returns, mirror_scene, symbol
Something is understood, by somebody 100: epiphany, open_ending, question_unanswered, circular_return`),
  G('young_adult', 'Young adult', 'For the first time, and it matters more than anything', 'E2 P2', `Out of place 15: fish_out_of_water, identity_crisis, social_pressure
People of one's own 45: found_family, friendship_tested, first_kiss
The adults are wrong 65: disbelieved, reveal, steps_out_of_line
A choice of one's own 95: hard_choice, courage, epiphany
Changed 100: transformation, name_or_title_earned`),
  G('middle_grade', 'Middle grade', 'Brave, funny and on the side of the child', 'H2 P2 C3', `Something extraordinary 12: threshold, hook, strange_inheritance, legendary_object
Friends 35: team_assembles, loyal_companion, animal_companion, odd_couple
The grown-ups cannot help 60: disbelieved, trapped, courage
They work it out themselves 92: payoff, team_works, rules_exploited
Home, and a little bigger 100: homecoming, shared_meal, name_or_title_earned`),
  G('comedy', 'Comedy', 'It gets worse, and that is what is funny', 'H1 P4', `A person with a blind spot 12: fatal_flaw, absurd_logic, deadpan
It gets out of hand 50: comic_escalation, farce, misunderstanding
Everybody in one room 88: convergence, farce, public_humiliation
Put right, more or less 100: reconciliation, comeuppance, happily_ever_after`),
  G('war', 'War', 'What it does to those who are in it', 'T2 E3 I4', `Before 10: farewell, quiet_realism, courage
The first time 30: sudden_death, fight, breakdown
Those beside you 55: found_family, gallows_humor, test_of_loyalty
An order nobody should be given 80: moral_dilemma, hard_choice, sacrifice
After 100: grief, homecoming, last_words, silence_speaks`),
  G('western', 'Western', 'A hard land, and somebody who will not look away', 'T2 I4', `A stranger 12: hidden_identity, standoff, fish_out_of_water
The town will not act 40: social_pressure, public_humiliation, ultimatum
An old debt 65: wound_revealed, regret, rivalry
The street at noon 95: standoff, fight, climax
Riding on 100: farewell, bittersweet, legacy`),
  G('superhero', 'Superhero', 'What is owed by those who can', 'P2 T3 W4', `Power arrives 20: power_unleashed, transformation, inciting_incident
Two lives 45: kept_secret, double_bind, disguise
A mirror for an enemy 70: villain_has_a_point, foil, other_self
The city or the one 90: hard_choice, hostage, sacrifice
Standing up again 97: courage, community_rallies, climax`),
  G('family_saga', 'Family saga', 'What passes from one generation to the next', 'E2 I3', `The house and its people 12: telling_detail, shared_meal, legacy
What is not spoken of 40: kept_secret, silence_speaks, shame
Those who leave 60: farewell, broken_promise, time_jump
It comes out 85: confession, reveal, secret_kinship
Those who remain 100: reconciliation, homecoming, bittersweet, circular_return`),
];
