import type { Technique } from '../points.js';
import { points } from './notation.js';

/**
 * Tropes and techniques, by what they are mostly about. T tension, M mystery,
 * E emotion, S surprise, P momentum, H humor, R romance, W wonder, D dread,
 * C warmth, I insight, K character, L setting, O world. The amounts are a starting guess; a project changes them.
 */
const LIBRARY: Record<string, string> = {
  'Who somebody is': `
want_stated_or_shown|K3 P1|the reader learns what somebody wants, from what they say or reach for
contradiction_in_a_person|K3 I1|two things that do not fit are both true of one person
choice_under_pressure|K4 T2|somebody shows who they are by what they do when it costs
habit_or_ritual|K2 L1|a small thing somebody always does, and what it is for
private_self|K3 E2|what somebody is like when they think nobody sees
voice_all_their_own|K2 H1|nobody else in the story would have said it that way
seen_by_a_stranger|K3 I1|somebody who does not know them says what everybody close has missed
history_in_an_object|K2 E2|a thing somebody keeps, and why
competence_at_work|K2 O1|somebody does what they are good at, and it is a pleasure to watch
self_deception|K3 H1|somebody explains themselves, and has it wrong
line_not_crossed|K3 T1|what somebody will not do, even now
changed_by_it|K4 E1|somebody does what they would not have done before
want_against_want|K2 T3|two people in one room each need what the other cannot give`,
  'Where it happens': `
place_with_a_purpose|L3|a place is shown by what people do there
place_against_person|L3 T2|the place itself is in the way
sense_beyond_sight|L2|a place by its smell, its sound, its cold
geography_that_matters|L3 T1|where things stand decides what can happen
weather_at_work|L2 T1|weather that does something to the scene
place_through_eyes|L2 K2|what somebody notices about a place gives them away
place_changed|L3 E1|somewhere we have been, and it is different now
crowd_as_place|L2 W1|the people of a place make it what it is
lived_in_mess|L2 C1|signs of the people who were here before the scene
threshold_crossed|L3 W1|going in, and the rules are others inside
history_in_the_walls|L2 O2|what happened here can still be seen`,
  'How the world works': `
rule_shown_in_use|O3|a rule of the world is learned by watching somebody use it
rule_has_teeth|O3 T3|somebody meets the rule from the wrong side
price_paid_on_page|O3 E2|what the magic, the law or the machine takes, seen being taken
law_with_a_loophole|O3 M1|a law, and the gap in it
money_and_who_has_it|O2 I2|what things cost here, and who pays
custom_that_binds|O2 H1|what is done and not done, and what happens to those who do not
faith_in_practice|O2 K1|what people here believe, by what they do about it
history_still_live|O3 M1|something long ago is still being paid for
class_made_visible|O2 I2|one look says who stands where
word_of_their_own|O1 H1|a word, an oath or an insult that only this world has
system_against_person|O3 K1 T2|the way things work here grinds one particular person
everyday_wonder|O2 W2|what would amaze us is ordinary to them
two_systems_collide|O3 T2|law against magic, money against faith: both cannot hold
living_made|O2 L1|how somebody here earns their bread`,
  'Pressure and conflict': `
ticking_clock|T4 P2|a deadline the characters may miss
raised_stakes|T3 P2|there is suddenly more to lose
setback|T3 P1|an attempt fails and leaves things worse
confrontation|T3 E2|two people face what stands between them
hard_choice|T3 E3|every option costs something that matters
dramatic_irony|T3 H1|the reader knows what a character does not
narrow_escape|T3 P3|danger is avoided at the last moment
subtext|T2 E1|what is said is not what is meant
standoff|T4|nobody can move first without losing
ultimatum|T3 P2|do this, or else
interrogation|T3 M2|one person tries to get the truth out of another
hostage|T4 E1|somebody is held to force another's hand
blackmail|T3 M1|a secret is used as a weapon
trapped|T4 D1|there is no way out that anyone can see
stealth|T4 P1|being seen would be the end of it
cat_and_mouse|T3 P2|hunter and hunted take turns ahead
double_bind|T3 I1|obeying one duty breaks another
pressure_cooker|T3 E1|people who should not be together cannot leave
hidden_in_plain_sight|T3 M1|the danger is in the room and nobody has noticed
moral_dilemma|T2 I3 K1|there is no clean answer, and somebody must give one
test_of_loyalty|T2 E2|somebody has to show whose side they are on
public_humiliation|T2 E3|somebody is brought low in front of others
broken_promise|E2 T2|a word given is not kept
rivalry|T2 P1|two people want the same thing
power_struggle|T3 I1|who is in charge is being decided
trial|T3 I2|somebody is judged, in a court or out of one
escalation|T2 P3|each answer is bigger than the last`,
  'Pace and structure': `
cliffhanger|T3 P3 M1|a break at the moment of greatest uncertainty
chase|P4 T2|pursuit
fight|T3 P3|open physical conflict
in_medias_res|P3 M1|the scene opens in the middle of things
plan_goes_wrong|S2 T2 P2|the plan the reader knows about breaks
inciting_incident|P3 M1|the event that makes the story unavoidable
point_of_no_return|T3 P3|a door closes behind them
midpoint_shift|S2 P3|what the story is about changes
all_is_lost|E4 T2|the plan, the hope and the help are gone
climax|T4 E3 P2|the question of the story is answered by what somebody does
montage|P3|much time passes in a few strokes
time_jump|P2 M1|the story lands later, and what happened between is a question
flash_forward|M2 T2|a glimpse of what is coming, without how
flashback|M1 E2|the past explains, or unsettles, the present
parallel_action|T2 P2|two lines run at once and sharpen each other
race|P4 T1|whoever gets there first wins
hook|M2 P2|a first line or image that cannot be left alone
button|H1 P1|a last line that closes the scene with a snap
smash_cut|P2 H1|an abrupt cut that makes its own comment
convergence|P3 S1|separate threads meet
countdown_structure|T2 P2|the scenes themselves count toward something
plan_unexplained|M2 P2|a plan is agreed and the reader is not told it
fun_and_games|P2 H1 W1|the story delivers what its premise promised
regroup|C1 P1|the survivors count what is left and choose again`,
  'Questions and clues': `
open_question|M3 P1|a question is raised and left open
planted_clue|M3|a detail that will matter, in plain sight
red_herring|M3 S1|a detail that points the wrong way
foreshadowing|M2 T1|a hint of what is to come
kept_secret|M2 T2|somebody visibly holds something back
unreliable_narrator|M3 S1|reason to doubt who is telling this
prophecy|M2 W2|a promise or warning about the future
the_body|M3 T1|the crime is found
locked_room|M4|it cannot have happened, and it did
false_solution|M2 S2|an answer that fits, and is wrong
alibi_breaks|M2 T2|a story that held no longer does
missing_person|M3 E1|somebody is not where they should be
cipher|M3 W1|a message that has to be worked out
strange_inheritance|M3 P1|the dead leave something that asks questions
macguffin|P2 M1|a thing that everybody wants
conspiracy|M3 T2|the threads lead to the same hidden hand
hidden_identity|M3 T1|somebody is not who they say
conflicting_accounts|M3 I1|the same event, told so that both cannot be true
clue_reinterpreted|M2 S3|a known fact turns over and shows its other side
fair_play_challenge|M2 H1|the reader now has all that is needed
amnesia|M3 E1|somebody does not know their own part in it
detectives_deduction|M1 S2 I1|the pieces are put together aloud
cold_trail|M2 T1|the best lead ends in nothing`,
  'Turns and revelations': `
plot_twist|S5 P1|what the reader took for granted turns out false
reversal|S3 P2|fortunes or power change hands
reveal|S3 E1|something hidden comes out
false_victory|S2 T2|a win that is not one
unexpected_ally|S2 E1|help from where it was not looked for
betrayal|E3 S3 T1|trust is broken
payoff|E2 S2|something set up earlier comes good
recognition|S3 E3|somebody sees who another person really is
false_defeat|S3 P2|a loss that was part of the plan
mole|S2 T3|one of us is one of them
double_cross|S3 T2|the deal was never going to be kept
back_from_the_dead|S4 E1|somebody thought gone returns
sudden_death|S4 E3|somebody is killed with no warning
wrong_villain|S3 M2|the enemy was somebody else
secret_kinship|S3 E2|they are related, and did not know
pyrrhic_victory|E3 I2|it was won, and cost too much
unwitting_cause|S2 E3|the hero's own act brought this about
perspective_flip|S3 I2|the same story from the other side means something else
irony_of_fate|S2 I2|what was done to prevent it brings it about
heel_turn|S3 T2|a friend chooses the other side
rescue_reversed|S2 H1 P2|the one in need of rescue does the rescuing
genre_shift|S4 W1|the story turns out to be another kind of story`,
  'The heart': `
sacrifice|E5|somebody gives up what they need for somebody else
loss|E4|somebody or something is gone
confession|E3 S1|somebody says what they have been hiding
vulnerability|E3 K2|a guarded person lets it show
reunion|E3|people parted meet again
reconciliation|E3|a breach is mended
quiet_moment|E2 T-2|a breather that lets things sink in; it lowers tension
grief|E4 I1|living on after a loss
forgiveness|E3 C2|a debt is let go
farewell|E4|a parting that both know is one
last_words|E4 M1|what somebody says when there is no more time
homecoming|E3 C2 L1|a return, and what has changed
shame|E3 I1|somebody sees themselves as they fear to be seen
jealousy|E2 T2|wanting what another has
regret|E3 I1|the road not taken is looked at
unsent_message|E3 M1|what was never said to the one it was for
silent_scene|E2 T1|everything is said without a word
courage|E3 P1|somebody afraid does it anyway
breakdown|E4 T1|somebody who has held on lets go
pride_in_another|E2 C2|somebody is seen, and approved of
mercy|E3 S1 I1|somebody spares one who would not have spared them
bittersweet|E3 I1|glad and sorry at once
catharsis|E4 T-2|what was held in comes out; it lowers tension
memento|E2 M1|an object that carries a person or a time`,
  'Who they are': `
save_the_cat_moment|C2 E1 K2|an early small act that makes the reader side with somebody
refusal|T1 I1 K1|somebody says no to what the story asks
mask_slips|S2 M1 E1 K2|for a second somebody shows who they are
fatal_flaw|T2 I2 K3|what makes them strong begins to undo them
want_against_need|I3 E1 K3|what somebody chases is not what would help them
epiphany|I4 E1|somebody understands, and cannot go back
temptation|T3 I1|the easy way is offered
corruption|T2 I2 D1|somebody crosses a line they had drawn
redemption|E4 I1|somebody makes good
wound_revealed|E3 I1 K2|why somebody is the way they are
mentor|C2 I1|somebody passes on what they know
mentor_lost|E3 T1|the one who knew what to do is gone
foil|I2 H1 K2|two people whose difference shows who each is
antihero_line|T2 I2 K2|somebody we like does what we cannot
villain_has_a_point|I3 T1|the enemy is right about something
competence|W1 P2|somebody is very good at what they do
underdog|E2 P1|the one nobody bets on steps up
training|P2 C1|somebody becomes able
power_unleashed|W2 P2 T1|what somebody can do is seen for the first time
identity_crisis|I2 E2|somebody no longer knows who they are
transformation|W1 I2 E1|somebody is not who they were at the start
legacy|E2 I2|what is handed down, wanted or not
steps_out_of_line|S1 E1 P1 K2|somebody timid does something bold
name_or_title_earned|E2 P1|others call somebody by what they have become`,
  'Company and comfort': `
found_family|C4 E1|strangers become each other's people
shared_meal|C3|people eat together, and are together
small_kindness|C3|a little thing done for no return
cozy_detail|C2 W1 L1|a place the reader would like to stay in
comfort_after_hurt|C3 E2|somebody is looked after
inside_joke|C1 H2|a joke only they have
team_assembles|P2 C1 H1|one by one, those who will do it are found
team_works|P2 C2|everybody's part fits
loyal_companion|C3|somebody who simply stays
animal_companion|C2 H1|a creature with a mind of its own
festival|C2 W2 L2|a community at play
craft_and_care|C2 I1 K1|making or mending something with attention
community_rallies|C3 E2 S1|those once helped come to help
home_made|C3 E1|a place becomes theirs
friendship_tested|E2 T2|a bond is strained and shows what it is
intergenerational_bond|C2 I2|the old and the young have something for each other
truce|C1 S1 T1|enemies stop, for now
ritual|C2 I1|a thing done the same way, because it is theirs`,
  'Love': `
slow_burn|R3 T1|attraction that nobody acts on yet
forced_proximity|R2 T1|two people who cannot get away from each other
enemies_to_lovers|R3 T2|hostility that is turning into something else
declaration|R4 E2|love is spoken or shown
meet_cute|R2 H2|a first meeting that is a story in itself
friends_to_lovers|R3 C2|an old friendship looks different
fake_relationship|R2 H2 T1|they pretend, and then it is not quite pretending
second_chance|R3 E2|two people who had their chance get another
forbidden_love|R3 T3|everything around them says no
love_triangle|R2 T2|somebody has to choose
only_one_bed|R2 H1 T1|the room is smaller than was hoped
almost_kiss|R3 T2|and then the door opens
first_kiss|R4 E1|it happens
jealous_moment|R2 T1 H1|somebody minds, and did not expect to
grumpy_sunshine|R2 H2|one of them glows and the other glowers
touch|R3|a hand, a sleeve, a second too long
seen_by_the_other|R2 E2 K1|somebody is understood without explaining
dark_moment|E4 R1 T1|it is over between them
grand_gesture|R3 E2 S1|somebody risks looking foolish for love
marriage_of_convenience|R2 T1 H1|a wedding for reasons that have nothing to do with love
secret_admirer|R2 M2|somebody loves, and does not say who
pining|R3 E1 K1|wanting from a distance
love_letters|R3 E1|they are braver on paper
happily_ever_after|R3 C3 E1|they are together, and it will hold
happy_for_now|R3 C2|they are together, and that is enough
fated_mates|R3 W2|something larger has paired them
rescue_each_other|R2 P2 E1|each gets the other out`,
  'Laughter': `
comic_relief|H3 T-1|a laugh that lets the pressure out
banter|H2 P1|quick talk with an edge of play
running_gag|H2|a joke that comes back changed
fish_out_of_water|H2 W1|somebody where they do not know the rules
misunderstanding|H2 T1|two people talk about different things
callback|E1 H1|an earlier line or image returns with new meaning
deadpan|H3|the absurd reported as if it were nothing
slapstick|H3 P1|bodies and objects do not cooperate
farce|H3 P2|doors, lies and bad timing
disguise|H2 T2|somebody is dressed as what they are not
comeuppance|H2 E1 S1|the pompous get what they ordered
rule_of_three|H2|twice the same, and then not
absurd_logic|H2 W1|a mad premise followed faithfully
satire|H2 I3|laughing at something that deserves it
gallows_humor|H2 D1|a joke because it is that bad
understatement|H2|much less is said than happened
comic_escalation|H3 P1|a small lie needs a bigger one
odd_couple|H2 C1|two people who should not share a kitchen
breaking_the_fourth_wall|H2 S1|the story looks at the reader`,
  'Fear': `
wrongness|D3 M1|a detail that should not be so
isolation|D2 T1|nobody would hear
warning_ignored|D2 T1|somebody said not to go there
unseen_threat|D4|it is there, and is not shown
false_scare|D1 S2 H1|it was only the cat
jump_scare|D2 S3|it was not the cat
uncanny_double|D3 W1|something like us, and not
monster_shown|D3 W2 S1|it is seen at last
body_betrays|D3 E1|the danger is inside
haunting|D3 M2|the past will not stay there
picked_off|D3 T2|there are fewer of them
safe_place_breached|D3 T2|it is in here
disbelieved|D2 E2|somebody tells the truth and nobody listens
sanity_doubted|D3 M2|it may all be in the mind, and that would be no better
evil_child|D3 S1|innocence is not
forbidden_knowledge|D2 W2 M1|some things were better not known
cosmic_indifference|D3 W2 I1|it does not even hate us
last_one_standing|T3 D2 E1|one is left to face it
it_is_not_over|D3 S2|the hand moves
folk_ritual|D3 W1 M1 O2|the village knows something the visitor does not`,
  'Worlds and marvels': `
sense_of_wonder|W4|the reader is shown something astonishing
world_reveal|W3 M1 O2|the world turns out larger or stranger than it seemed
threshold|W2 P2 L2|somebody crosses into another world
magic_has_a_price|W2 T2 O2|power takes something in return
first_contact|W4 T1 M1|the other is met
impossible_place|W3 D1 L3|a place that cannot be
lost_civilization|W3 M2|somebody was here before
strange_custom|W2 I1 O2|other people live otherwise, and it makes sense
invention|W2 P1 O2|a thing that changes what can be done
map_and_journey|W2 P2 L2|the road, and what lies along it
legendary_object|W2 M1 O1|the thing from the stories is real
chosen_one|W2 T1|it had to be this one, or so it is said
chosen_one_refused|S2 I2|it did not have to be this one
level_up|W1 P3|a measurable step up in what somebody can do
system_message|W1 P1 H1|the rules of the world speak
rules_exploited|W1 S2 P1 O2|the rules of the world, used in a way nobody meant
alternate_history|W2 I2|one thing went differently
time_loop|W2 M2|the day begins again
time_paradox|W2 S2|cause and effect have changed places
other_self|W2 I2|somebody meets who they might have been
artificial_mind|W2 I2|a made thing asks what it is
nature_sublime|W3 E1|the world is large and does not mind us
dream_sequence|W2 M1|the mind tells its own version
ruin_of_the_future|W2 D1 I1|what is left of us`,
  'Ideas and voice': `
theme_stated|I2|somebody says what it is about, and nobody marks it
mirror_scene|I2 E1|a scene set against an earlier one
symbol|I2 M1|a thing that means more than itself
motif_returns|I2|a pattern the reader begins to see
moral_ambiguity|I3 T1|the story does not say who was right
social_pressure|I2 T2|what everybody expects weighs on somebody
class_or_power_seen|I3 O1|how the world is arranged shows through a detail
story_within_story|I2 M1 W1|a tale that comments on the one it is in
found_document|M2 I1|a letter, a file, a transcript
multiple_voices|I2 S1|another person tells it, and it is another story
stream_of_thought|I2 E1|the mind as it runs
direct_address|I1 E1|the teller speaks to somebody
time_dilated|T2 I1|a second takes a page
telling_detail|I2 L1|one exact thing in place of a description
juxtaposition|I2 S1|two things side by side say a third
silence_speaks|I2 T1|what is left out is what matters
question_unanswered|I3 M1|the story declines to say
circular_return|I2 E2|we are back where it began, and it is not the same
open_ending|I2 M2|it stops, and goes on in the reader
quiet_realism|I2 C1|an ordinary moment, exactly seen`,
};

export const TECHNIQUES: Technique[] = Object.entries(LIBRARY).flatMap(([group, text]) => text.trim().split('\n').map((line) => {
  const [id, worth, about] = line.split('|') as [string, string, string];
  return { id, name: id.replace(/_/g, ' '), group, points: points(worth), about };
}));
