import type { Anchor } from '../points.js';
import { beats, curve, points, type Beat } from './notation.js';

/**
 * Shapes of stories, and the paths inside them. A shape says how much of what
 * is wanted when. A path belongs to a shape and also names its beats: what
 * happens, and about where. A project takes either as it is, or as a template
 * to change. Descriptions are in our own words; where a path is widely known
 * under somebody's name, the name is given so that it can be found.
 */
export interface Shape { id: string; name: string; says: string; of?: string; curve: Anchor[]; every: Record<string, number>; beats: Beat[] }

const SHAPES_BY_ID = new Map<string, Shape>();

function shape(id: string, name: string, says: string, every: string, stages: string, path: string): void {
  SHAPES_BY_ID.set(id, { id, name, says, curve: curve(stages), every: points(every), beats: beats(path) });
}

/**
 * A path of a shape. `more` leans it its own way. Where the shape already asks
 * for a category, the path asks for more of it there. Where it does not, the
 * category has to come back every so often and not in every scene: a heist is
 * funny now and then. Only a strong lean (3) is asked of every scene.
 */
function path(of: string, id: string, name: string, says: string, more: string, text: string, stages?: string): void {
  const parent = SHAPES_BY_ID.get(of)!;
  const extra = Object.entries(points(more));
  const base = stages ? curve(stages) : parent.curve;
  const every = { ...parent.every };
  for (const [category, amount] of extra) if (!base.some((one) => one.want[category])) every[category] = Math.min(every[category] ?? Infinity, Math.max(1, 4 - amount));
  const leaned = base.map((one) => {
    const want = Object.fromEntries(Object.entries(one.want).map(([category, bound]) => [category, { ...bound }]));
    for (const [category, amount] of extra) {
      const strong = amount >= 3 && !base.some((other) => other.want[category]);
      if (!want[category] && !strong) continue;
      const add = strong ? amount - 1 : amount;
      want[category] = { ...want[category], min: (want[category]?.min ?? 0) + add };
      if (want[category].max !== undefined) want[category].max += add;
      if (want.total?.max !== undefined) want.total.max += add;
    }
    return { at: one.at, want };
  });
  SHAPES_BY_ID.set(id, { id, name, says, of, curve: leaned, every, beats: beats(text) });
}

// ---- classic ----

shape('three_act', 'Three acts', 'Rises to the middle, dips, peaks near the end and settles', 'M4 H6',
  '0: all5-14 M2 P1 | 25: all7-16 T3 | 50: all9-18 T3 S2 | 75: all7-16 T3 E3 | 90: all12-24 T5 P3 E2 | 100: all5-14 T0-5 E4', `
0 Opening: how things are, and what is missing
12 The disturbance: something happens that cannot be ignored
25 The first door: somebody commits, and there is no way back
50 The middle: what they thought they were doing turns out to be something else
75 The second door: the worst has happened, and it shows the way
90 The climax: the question of the story is answered by what somebody does
100 The new balance: how things are now`);
path('three_act', 'fifteen_beats', 'Fifteen beats', 'A close-set beat sheet, in the manner of Save the Cat', '', `
0 Opening image: a picture of life before
5 Theme stated: somebody says what the story will be about, and is not heard
8 Set-up: everything that needs mending
10 Catalyst: the news, the meeting, the blow
15 Debate: should they?
20 Into two: they choose, and enter a world that works the other way up
22 The second story: somebody new, often love or friendship, who carries the theme
35 The promise of the premise: what the reader came for
50 Midpoint: a false victory or a false defeat, and the stakes rise
62 The enemies close in: pressure from outside, doubt within
75 All is lost: something dies, or as good as
80 The dark night: before the answer
85 Into three: the second story hands them the answer
92 Finale: they take the old world apart with what they have learned
100 Final image: the opposite of the first`);
path('three_act', 'seven_points', 'Seven points', 'Built from the ending backwards: turns and pinches', '', `
0 Hook: the opposite of where it will end
20 First turn: the world gets larger
37 First pinch: the enemy shows strength
50 Midpoint: from being acted on to acting
62 Second pinch: everything is taken away
78 Second turn: the last piece is found
95 Resolution: what the story was going toward`);
path('three_act', 'rising_crises', 'Rising crises', 'Straight into trouble and one crisis after another, with the past told on the run (the Fichtean curve)', 'P1', `
0 In the thick of it: no introduction
15 First crisis: got through, at a price
30 Second crisis: harder, and it explains something of the first
45 Third crisis: what was relied on fails
60 Fourth crisis: those who help are drawn in
75 Fifth crisis: the way they have always done it no longer works
88 The climax: every crisis was a step toward this one
100 The fall: short`);
path('three_act', 'story_circle', 'Story circle', 'Eight steps out and back, in the manner of Dan Harmon', '', `
0 You: somebody in a zone of comfort
12 Need: and they want something
25 Go: they enter an unfamiliar situation
38 Search: and adapt to it
50 Find: they get what they wanted
63 Take: and pay a heavy price for it
78 Return: they go back where they came from
100 Change: having changed`);
path('three_act', 'four_quarters', 'Four quarters', 'Two halves of two: respond, then attack', '', `
0 The first quarter: a life, and what threatens it
24 The first plot point: the real story begins
37? A reminder of the enemy: pure opposition, seen plainly
50 New information: from running to fighting back
62? A second reminder: it is stronger than was thought
75 The last new fact: from here on nothing new comes in
92 They bring it about: the hero, and nobody else
100 After: earned`);

shape('five_act', 'Five acts', 'Climbs to a peak in the middle, and falls from it', 'T3 M4 I4',
  '0: all4-12 M2 | 25: all7-16 T3 | 50: all12-24 T4 S3 P2 | 75: all8-18 T3 E3 D1 | 90: all9-22 E5 T2 | 100: all4-12 E3 I2', `
0 Exposition: the people, the place and the tinder
18 Rising action: the spark, and what it catches
50 The peak: the moment after which nothing can be as it was
72 Falling action: what was set going comes back
92 Catastrophe or release: the last consequence
100 The quiet after: somebody is left to say what it was`);
path('five_act', 'tragedy', 'Tragedy', 'Somebody great undone by what made them great', 'I1', `
0 At the height: loved, able and nearly blind
15 The temptation: what they want is within reach
32 The deed: it is done, and it works
50 The crest: everything they wanted
62 Things slip: those who loved them step back
78 Too late: they see it
92 The end: by their own hand, in one way or another
100 Those who remain: order, and a hollow in it`);
path('five_act', 'revenge', 'Revenge', 'A wrong, a vow and the cost of keeping it', 'T1', `
0 What they had: and who
10 The wrong: it is taken
20 The vow: and what is given up for it
40 The first name: revenge is taken once, and it does not help
55 The wrong becomes theirs: somebody innocent pays
72 A way out offered: refused
90 Face to face: it is not what they imagined
100 What is left of them: an answer to whether it was worth it`);
path('five_act', 'icarus_rise_and_fall', 'Rise and fall', 'An empire, a band, a marriage: up together, down apart', 'P1', `
0 Nobodies: hungry, and together
18 The break: luck and nerve
35 Unstoppable: everything they touch
50 The top: one of them looks down
65 Excess: what held them together is spent
80 The breach: said and not taken back
92 The fall: public
100 Years later: two of them, a bench or a bar`);
path('five_act', 'courtroom', 'Trial', 'Two stories about the same night, and twelve people to choose', 'M1', `
0 The act: seen, or half seen
10 The case nobody wants: taken
25 The other side opens: it looks finished
45 The witness: the story cracks
60 The lawyer learns something: and may not say it
78 The stand: the one who should not testify does
92 The verdict: not the same thing as the truth
100 On the steps: what is known, and to whom`);

shape('four_part', 'Four parts and a turn', 'Interest from contrast and not from a fight: a turn, and then the whole is seen anew', 'W3 I3 S6',
  '0: all3-10 W1 I1 | 30: all4-11 I1 W1 | 60: all7-16 S3 W2 | 85: all5-13 I3 E1 | 100: all4-11 I2 E2', `
0 Introduction: the people and the place, as they are
25 Development: more of the same, deeper
55 The turn: something from elsewhere, not obviously connected
85 The whole: how the turn and the rest belong together`);
path('four_part', 'kishotenketsu', 'Kish\u014dtenketsu', 'The East Asian four-part form: ki, sh\u014d, ten, ketsu', '', `
0 Ki: a situation, without a problem
25 Sho: it is followed, and grows familiar
55 Ten: the twist: another thing altogether is set beside it
82 Ketsu: the two are seen as one`);
path('four_part', 'jo_ha_kyu', 'Jo-ha-ky\u016b', 'Slowly, then broken, then fast: the rhythm of Noh', 'P1', `
0 Jo: slow, and full of what may come
25 Ha: the pattern breaks, and breaks again
80 Kyu: everything at once
100 The stop: sudden, and quiet`, '0: all3-9 W1 | 30: all5-13 T2 | 70: all8-18 T3 S2 | 90: all12-26 P4 T3 E2 | 100: all3-10 E2 I1');
path('four_part', 'quiet_novel', 'Quiet novel', 'Little happens, and nothing is the same afterwards', 'C1 I1', `
0 An ordinary day: watched closely
20 A small change: a visitor, a letter, a season
40 Habits shift: nobody remarks on it
60 Something is noticed: and cannot be unnoticed
80 A conversation: almost had, or had at last
100 An ordinary day: it is not the same day`);
path('four_part', 'healing_fiction', 'Healing fiction', 'A small shop, a few customers and the reader is better for it', 'C2', `
0 The place: a caf\u00e9, a library, a bakery, and somebody worn out
18 The first guest: and what they cannot say
38 The second guest: a different trouble, the same table
58 The keeper's own trouble: it was there all along
80 The guests return: with something in their hands
100 Open tomorrow: the light in the window`);

// ---- the journey and the great plots ----

shape('journey', 'The journey', 'Out into the unknown, down to the bottom, and home with something', 'W3 T3 C5',
  '0: all4-12 W1 M1 | 25: all7-16 W2 P2 | 50: all9-19 T4 W1 | 65: all9-19 T3 E3 | 90: all12-25 T5 E3 | 100: all4-13 E2 C2', `
0 Home: and why it cannot last
12 The call: from outside, or from within
25 Crossing: the known is behind them
50 The deepest place: they face what they fear most
70 The way back: it does not let them go
90 The last test: with all they have learned
100 Return: with something for those at home`);
path('journey', 'heros_journey', 'Hero\u2019s journey', 'Twelve steps, after Campbell and Vogler', '', `
0 The ordinary world: before
8 The call: to adventure
13 The refusal: and the fear in it
18 The mentor: a gift, a word, a push
25 The threshold: crossed
38 Tests, allies, enemies: who is who
50 The inmost cave: approached
58 The ordeal: a death of some kind
68 The reward: taken up
78 The road back: pursued
90 Resurrection: the last and purest test
100 The elixir: brought home`);
path('journey', 'heroines_journey', 'Heroine\u2019s journey', 'Away from what one was told to be, down, and back to being whole, after Maureen Murdock', 'I1 C1', `
0 Turning away: from what she was given to be
15 Taking up their ways: allies in the world that counts
30 The road of trials: she succeeds
45 The success: and it is hollow
58 The descent: she stops
70 What was lost: is looked for
82 Mending the break: with a mother, a sister, herself
95 Both: strength and tenderness, no longer at war
100 Whole: and with others`);
path('journey', 'the_quest', 'The quest', 'A company, a goal and a road', 'W1', `
0 Trouble at home: only one thing can help
12 The company: each with a reason
25 The road: first dangers
42 The place of rest: and its temptation
58 The company breaks: somebody is lost
75 In sight of it: and it is not as they were told
90 The last ordeals: one by one
100 The goal: gained, or understood`);
path('journey', 'overcoming_the_monster', 'Overcoming the monster', 'It is out there, it is stronger, and somebody has to go', 'D1 T1', `
0 The shadow: something is taking people
15 The one who will go: and why
30 Preparing: all goes well enough
48 The first meeting: a disaster
65 In its power: no hope
88 The fight: its one weakness
100 Freed: and what it guarded`);
path('journey', 'voyage_and_return', 'Voyage and return', 'Down the rabbit hole and back', 'W2', `
0 Bored or careless: not looking where they are going
12 The fall: into elsewhere
30 Delight: nothing is as at home
50 It darkens: this place has rules too
72 Nightmare: it wants to keep them
88 The escape: only just
100 Awake: was it so? something came back with them`);
path('journey', 'rags_to_riches', 'Rags to riches', 'Something in them that nobody sees, and the world catching up', 'C1', `
0 At the bottom: overlooked
18 Out into the world: a first success
38 Everything at once: too soon
55 It is all taken away: midnight
72 On their own: with what cannot be taken
90 The final test: seen for who they are
100 Their place: and it fits`);
path('journey', 'rebirth', 'Rebirth', 'Somebody frozen, and what thaws them', 'E1 C1', `
0 In the cold: they have arranged it so
15 A hand held out: struck away
35 It seems to go well: for them
55 The threat returns: they are truly alone
75 The deepest night: they see their own life from outside
90 The thaw: somebody loves them, or they love
100 Morning: they open the window`);
path('journey', 'found_family_road', 'Found family', 'People nobody wanted, wanted by each other', 'C2 H1', `
0 Alone: each in their own way
15 Thrown together: against their will
32 It works, once: nobody says so
50 A home: a fire, a van, a ship
65 The old life calls: somebody could go back
78 The break: somebody goes
92 They come back: for each other
100 The table: one chair more`);
path('journey', 'fugitives', 'On the run', 'Two people, one car and everybody after them', 'P1 T1', `
0 The mistake: and one second to decide
12 Gone: no way back
30 First night: who are you?
48 The good day: it will not last
62 The net: somebody recognized them
80 The last road: one of them wants to stop
95 The edge: caught, or free, or both
100 What was said of them: after`);

shape('fortunes', 'Fortunes', 'Told by how well things go: the line of somebody\u2019s luck, up and down', 'E2 H5 I4',
  '0: all4-12 E1 | 25: all6-15 T2 | 50: all8-18 E3 T2 | 75: all8-18 E3 S1 | 100: all6-16 E4 I1', `
0 Where they stand: high or low
30 Which way it is going: and why
60 The turn of the wheel: it goes the other way
100 Where they end: and what the difference is worth`);
path('fortunes', 'steady_rise', 'Steady rise', 'Better and better, and each step earned', 'C1', `
0 Low: and hopeful
25 The first step: small and real
50 A larger one: with help
75 Nearly: a wobble
100 High: they look back down the stairs`);
path('fortunes', 'steady_fall', 'Steady fall', 'Worse and worse, and each step understandable', 'D1 I1', `
0 High: and safe
25 The first concession: anyone would have
50 The second: it covers the first
75 No longer able to stop: they know it
100 Low: the light is left on`);
path('fortunes', 'man_in_a_hole', 'Down and up', 'Somebody gets into trouble and gets out of it again', 'H1', `
0 Doing well enough: whistling
20 In: the hole
50 At the bottom: it is deeper than it looked
75 Climbing: with what is down there
100 Out: better off than before`);
path('fortunes', 'up_and_down', 'Up and down', 'They fly, and then they fall', 'W1', `
0 On the ground: wanting
25 Wings: it works
50 As high as it goes: nobody can tell them anything
75 Something melts: too late to turn
100 The sea: and who was watching`);
path('fortunes', 'cinderella', 'Up, down, up', 'A gift, midnight, and the shoe fits', 'R1 C1', `
0 In the ashes: unseen
25 The gifts: one after another
45 The ball: everything
55 Midnight: lower than before, because now they know
80 Looked for: from door to door
100 It fits: for good`);
path('fortunes', 'down_up_down', 'Down, up, down', 'They recover, and it was that which destroyed them', 'M1 D1', `
0 A blow: early
30 They fight back: and win
50 All is well: except one question
70 They ask it: they would have done better not to
100 The answer: it was always so`);

// ---- told out of order ----

shape('nonlinear', 'Out of order', 'The order of telling is where the interest is', 'M2 S4 I4',
  '0: all6-15 M3 P1 | 30: all6-15 M3 | 60: all8-18 M2 S2 T2 | 85: all11-24 S4 E3 | 100: all5-14 E3 I2', `
0 A piece: without the rest
25 Another: it does not fit
50 The pieces touch: the reader begins to see
80 The piece that was missing: everything moves
100 The whole: or as much of it as there is`);
path('nonlinear', 'frame_story', 'Frame story', 'Somebody tells it to somebody, and that is a story too', 'I1', `
0 Two people: and a reason to tell
10 It begins: long ago
35 Interrupted: the listener doubts
60 The teller leaves something out: and is asked
82 The past reaches the room: they were in it
100 The telling is over: and the listener must do something`);
path('nonlinear', 'dual_timeline', 'Then and now', 'Two times, one secret between them', 'M1 E1', `
0 Now: something is found
12 Then: it was new
30 Now: somebody does not want it looked into
48 Then: the summer it changed
65 Now: the wrong conclusion
82 Then: what happened
92 Now: somebody is told, and is old
100 The two times meet: an object, a hand`);
path('nonlinear', 'reverse_order', 'Backwards', 'From the end to the beginning, and the innocence of it hurts', 'E1', `
0 The end: it is over
20 Just before: why nobody tried
40 The lie: seen when it was told
60 When it was good: and the crack in it
82 The choice: they could have
100 The beginning: they meet, and do not know`);
path('nonlinear', 'many_witnesses', 'Many witnesses', 'One event, several tellers, no agreement', 'M1 I1', `
0 The event: from outside
15 The first witness: plausible
35 The second: so is this
55 The third: and somebody is lying
75 The one nobody asked: what they saw
100 What can be known: and what each needed it to be`);
path('nonlinear', 'time_loop_story', 'Time loop', 'The same day until it is lived right, or broken', 'W1 H1', `
0 The day: as it was
12 Again: exactly
25 No consequences: they try everything
42 Despair: it does not end
58 Learning: others are real
75 The one who cannot be saved: today
90 The day done well: or the way out
100 Tomorrow: unknown`);
path('nonlinear', 'braided', 'Braided', 'Three or more lives that will turn out to be one story', 'P1', `
0 The first strand: a person wanting something
8 The second: elsewhere
16 The third: another time or class or country
38 A shared thing: passes between them
58 They pass each other: only the reader sees
80 The knot: all in one place
100 Apart again: each carrying some of the others`);
path('nonlinear', 'mosaic', 'Mosaic', 'Documents, fragments, voices: the reader puts it together', 'M1 I1', `
0 The first fragment: dated
25 A gap: somebody has removed something
50 A second hand: comments in the margin
75 The fragment that contradicts: all the rest
100 The last page: who collected these, and for whom`);
path('nonlinear', 'circular', 'Circle', 'It ends where it began, and the reader is somewhere else', 'I1', `
0 The place: and a gesture
25 Away: it seems to go forward
50 The farthest point: this could be another life
75 The pull: small things repeat
100 The place: the same gesture, by the same person or another`);

// ---- suspense ----

shape('page_turner', 'Page-turner', 'High tension and momentum from the first scene on', 'S3 M3 H6',
  '0: all8-18 T3 P2 | 50: all10-20 T4 P2 | 90: all14-28 T6 P4 | 100: all6-16 E3', `
0 It starts: with something already going wrong
12 No way out of it: the hero is in
30 First blood: the enemy is good at this
50 It is not what it seemed: larger, and closer
72 Alone: the help is gone
90 The last hour: everything at once
100 Breath: and one thing not explained`);
path('page_turner', 'ticking_bomb', 'Against the clock', 'So many hours, and the reader can count', 'P1 T1', `
0 The clock starts: everybody is told how long
15 The first plan: reasonable
35 It costs time: and is wrong
50 Half gone: the clock is moved forward
68 The wrong place: they were sent here
85 The right place: minutes
95 The last second: a choice, not a wire
100 Stopped: what it was all for`);
path('page_turner', 'hunter_and_hunted', 'Hunter and hunted', 'Two clever people, each reading the other', 'M1', `
0 The other: at work
12 The hunter: assigned, or obsessed
28 A message: meant for one person
45 They speak: neither says who they are
60 The hunted hunts: at the hunter's home
78 What they share: more than is comfortable
92 The same room: at last
100 The empty place: afterwards`);
path('page_turner', 'conspiracy', 'Conspiracy', 'It goes all the way up', 'M1 D1', `
0 A small thing out of place: noted
12 The one who told them: is dead
28 Nobody by that name: records change
45 The insider: in a car park
58 Framed: now they are the story
75 The friend: was part of it
90 Made public: or nearly
100 Who believes it: a newspaper, folded`);
path('page_turner', 'heist', 'Heist', 'A crew, a vault and a plan the reader only thinks they know', 'H1 S1', `
0 The mark: and why they deserve it
12 The crew: one by one
28 The plan: as told
42 The rehearsal: one thing cannot be solved
55 It begins: on time
70 It goes wrong: here, here and here
85 It was meant to: what was not told
95 Away: count it
100 One of them is missing: or one bag is`);
path('page_turner', 'domestic_suspense', 'Behind closed doors', 'The danger has a key to the house', 'D1 M1', `
0 A happy house: described a little too well
12 A lie: about something that does not matter
30 Watching: phones, receipts
48 The other version: from the other side of the bed
62 Something is buried: in the garden or the past
80 Alone together: both know
92 The knife drawer: whichever way it goes
100 A happy house: again`);
path('page_turner', 'spy_story', 'Spies', 'Everybody lies for a living, and somebody means it', 'M1 I1', `
0 A crossing: that fails
14 Called back: one last thing
30 A false life: put on like a coat
46 The asset: is a person
60 There is a leak: in the building
76 Whom they serve: the wrong people know the answer
92 The exchange: on a bridge or a bench
100 In from the cold: or left there`);
path('page_turner', 'survival', 'Survival', 'The sea, the mountain, the cold, and what is in the pockets', 'E1', `
0 Setting out: a warning, a joke
10 It happens: in a moment
22 Taking stock: what there is
40 A plan: and hope
55 Nature answers: worse
70 The one who will not make it: knows
85 The last walk: beyond what can be done
100 Found: and never quite back`);
path('page_turner', 'death_game', 'Death game', 'Rules, rounds, and fewer players each time', 'D2 S1', `
0 Chosen: they wake, or they signed
10 The rules: and what losing means
25 The first round: it is real
42 Alliances: everybody counts the places left
58 The cruel round: it can only be won against a friend
75 Behind the glass: who is watching, and why
92 The last two: a way to win that is not in the rules
100 Out: with the money, and the names`);

shape('mystery', 'Mystery', 'A question always open, and an answer that surprises', 'S4 H6',
  '0: all5-14 M3 | 50: all7-16 M4 T2 | 80: all8-18 M3 T3 | 95: all10-24 S4 T3 | 100: all4-12 E2', `
0 Before: people with reasons
12 The crime: or the thing that cannot be explained
28 Questions: everybody hides something, mostly the wrong thing
50 The case turns over: it was about something else
72 The false answer: it fits, and somebody relaxes
92 The answer: it was in front of us
100 After: what the truth has done to those who are left`);
path('mystery', 'whodunit', 'Whodunit', 'A closed circle, a fair puzzle and a gathering at the end', '', `
0 The guests: and their grudges
12 The body: in the library, or the group chat
22 Nobody can leave: and nobody saw anything
38 Interviews: seven lies
52 A second death: that rules out the best suspect
68 The detective stops asking: and looks at a small thing again
88 Everybody in one room: one by one they are cleared
95 The name: and how
100 The one who guessed: and kept quiet`);
path('mystery', 'howcatchem', 'How will they be caught', 'The reader saw it done; now watch', 'T1 H1', `
0 The perfect crime: we are there
20 The detective: easy to underestimate
35 Just one more thing: the first thread
50 The murderer helps: too much
68 A mistake to cover a mistake: seen
85 They both know: only one can prove it
95 The trap: made of the murderer's own cleverness
100 A kind of respect: at the door`);
path('mystery', 'cozy_whodunit', 'Cozy whodunit', 'A village, a pastime, a corpse and a cat', 'C2 H1', `
0 The shop: and its regulars
12 The most disliked person in town: is dead
25 A friend is suspected: so somebody has to
42 Cake and gossip: the best evidence there is
58 The constable objects: fondly
75 A warning: under the door
90 Alone with the murderer: who was so nice
100 The kettle: everybody comes`);
path('mystery', 'hardboiled', 'Hardboiled', 'A tired detective, a client who lies and a city that does not care', 'I1 T1', `
0 The client: and what they do not say
15 An easy job: it is not
30 Beaten: a message
48 The rich: have a gate and a secret
62 The client lied: they knew that
78 The offer: to stop
92 What happened: and who will never pay for it
100 The street: rain`);
path('mystery', 'procedural', 'Procedural', 'A team, a board and the long work of getting it right', 'P1', `
0 The call: in the night
10 The scene: read by people who are good at it
28 The first suspect: released
45 The board: a line between two photographs
60 The one who takes it home: cannot sleep
75 A mistake: and somebody pays
90 The interview: a cup of tea, and a silence
100 Paperwork: and the next call`);
path('mystery', 'cold_case', 'Cold case', 'It was long ago, and somebody still sets a place at the table', 'E1', `
0 A box: opened
15 The family: they have stopped asking
30 Who they were: not only a victim
48 The town remembers: differently
65 The one who left: is found
82 It was known: by more than one
95 Told: to the one who waited
100 The name: said aloud`);
path('mystery', 'locked_room_mystery', 'Impossible crime', 'It cannot have been done, and here is how', 'M1 W1', `
0 The room: locked from inside
18 Every way it was not done: tested
38 A legend: that would explain it
55 It happens again: with witnesses
72 A wrong solution: brilliant
90 The trick: so simple
100 Why it was needed: which is worse`);

// ---- love ----

shape('romance', 'Romance', 'Attraction builds, breaks and comes good', 'R2 H3',
  '0: all5-14 R1 H1 | 50: all7-16 R3 E2 | 80: all8-18 E5 T3 | 100: all7-18 R4 E3', `
0 Before: somebody who thinks they are fine
12 They meet: and it is a nuisance
28 Thrown together: with a reason not to
50 Closer: something is admitted
68 The old wound: speaks up
80 It breaks: for a reason that is true
92 What it takes: somebody changes, and shows it
100 Together: and we believe it`);
path('romance', 'enemies_to_lovers_path', 'Enemies to lovers', 'They cannot stand each other, at length', 'T1 H1', `
0 The feud: with history
12 Stuck: with each other
25 The best argument: of their lives
38 A truce: with rules
50 A crack: the other is kind to somebody
62 The kiss: it was not planned
78 The old side calls: whose are you?
90 Stood up for: in front of everybody
100 Still arguing: happily`);
path('romance', 'friends_to_lovers_path', 'Friends to lovers', 'Everybody knew but them', 'C1', `
0 Best friends: comfortable
15 A date: with somebody else
30 A look: that lasts too long
45 What if it ruins everything: said to a third person
58 It happens: and is laughed off
75 The silence: the friend is missed more than the lover
90 Said plainly: no joke in it
100 Best friends: and`);
path('romance', 'fake_dating', 'Pretending', 'For the family, the visa or the inheritance', 'H1', `
0 Why it is needed: by Saturday
12 The contract: no feelings, clause four
28 In public: they are too good at it
42 Meeting the family: who love them
55 Nobody is watching: and they do not stop
70 Clause four: broken by one
82 It comes out: before everybody
94 With no contract: asked again
100 The photograph: a real one`);
path('romance', 'second_chance_path', 'Second chance', 'It did not work, and it never quite ended', 'E1', `
0 The return: to the same small town
14 They meet: civilly
30 Then: how it was
45 What each believes happened: is not the same
58 The letter that never came: or was kept back
75 Afraid again: they do it again
90 One of them stays: this time
100 Years: given back`);
path('romance', 'forbidden_path', 'Forbidden', 'Two houses, two ranks, two sides', 'T2', `
0 Two worlds: a wall between
15 Across the room: before they know who
30 In secret: a place of their own
48 The rules: somebody else is made an example
62 Seen: by the wrong person
78 Choose: say those who love them
92 Everything given up: by one, or both
100 What the wall is now: a door, or a grave`);
path('romance', 'romcom_path', 'Romantic comedy', 'Meet, lie, dance, lose, run', 'H2', `
0 A bad day: funny to others
10 A worse meeting: with a drink
25 A small lie: it would be rude to correct it
42 The montage of being happy: earned
58 The best friend sees it first: and says so
75 The lie walks in: at the party
86 Apart: with ice cream
95 The run: through something inconvenient
100 The speech: goes wrong, and right`);
path('romance', 'slow_burn_romance', 'Slow burn', 'Nothing happens, unbearably', 'R1 T1', `
0 Notice: nothing more
18 A habit: of looking for the other
35 A name: used for the first time
50 A hand: by accident
65 Almost: and an apology
80 The absence: teaches them
92 At last: quietly
100 The habit: shared`);
path('romance', 'love_against_the_odds', 'Love that ends', 'They do not stay together, and it was worth it', 'E2', `
0 Later: one of them remembers
12 They meet: at the wrong time
35 The good days: counted, though not by them
55 The news: a posting, an illness, a family
75 What can still be done: is done
90 The parting: nobody is to blame
100 Later: a light left on for it`);
path('romance', 'romantasy_path', 'Romantasy', 'A court, a curse and an enemy with beautiful hands', 'W2 T1', `
0 A mortal life: with a knife in it
10 Taken: or traded, or chosen
25 The court: beautiful, and it bites
38 The enemy: has a reason
50 Power wakes: and it is linked to theirs
62 One night: before
75 The betrayal: it was a bargain all along
90 The war: side by side
100 A crown: and its price in the next book`);

// ---- dread ----

shape('slow_burn', 'Slow burn', 'Quiet at first, with pressure that never lets go', 'T3 M3',
  '0: all3-9 M2 | 50: all5-12 T2 E1 | 85: all10-22 T5 E3 | 100: all4-12 E3', `
0 Still water: something under it
25 A ripple: explained away
50 It is not nothing: but who would believe it
72 The pressure: everybody feels it and nobody says so
88 It gives: all at once
100 Still water: again, and we know`);
path('slow_burn', 'folk_horror', 'Folk horror', 'The village is friendly, and has been expecting them', 'D2 W1', `
0 The road in: no signal
18 A welcome: with old songs
35 The custom: charming
52 The last visitor: a photograph
68 They have been kind: for a reason
85 The day itself: everybody is there
100 The harvest: good this year`);
path('slow_burn', 'gothic_path', 'Gothic', 'A house, a master and a locked wing', 'D1 R1 M1', `
0 Arrival: at dusk
18 The rules of the house: one door
35 Footsteps: above
50 Tenderness: and a lie in it
65 The door: open
82 The one who was there first: is there
95 Fire: or flood
100 The ruin: visited`);
path('slow_burn', 'obsession', 'Obsession', 'It began as interest', 'I1 D1', `
0 A small pleasure: harmless
20 A little more: nobody needs to know
40 Life is arranged around it: neatly
58 The first person hurt: explained
75 Alone with it: at last
90 What it wanted: all along
100 From outside: a stranger sees a room`);

shape('horror', 'Horror', 'Dread climbs, breaks, and is not quite gone', 'D2 H6 E5',
  '0: all4-12 D1 M1 | 30: all6-15 D3 T1 | 60: all9-19 D4 T3 | 88: all13-27 D5 T5 S2 | 100: all4-13 D2 E2', `
0 Ordinary: with one thing wrong
15 The warning: and why it is not heeded
30 The first sign: only one of them saw it
48 Cut off: and it is real
65 It has rules: they learn one, too late
88 Face to face: with it, and with what it knows of them
100 Morning: something is still wrong`);
path('horror', 'haunted_house', 'Haunted house', 'It was cheap, and now they know why', 'M1', `
0 The keys: and a very good price
14 A cold room: a child talks to nobody
30 What happened here: at the library
46 It wants something: from one of them
62 They leave: and cannot, or come back
80 The cellar: always
92 What it needed: given or refused
100 For sale: again`);
path('horror', 'slasher', 'Slasher', 'There are eight of them on Friday', 'P1 H1', `
0 Years ago: one night
12 Arriving: beer, jokes, a rule broken
26 The first: nobody notices
44 One by one: the reader counts
60 They know: and split up
76 The last one: stops running
92 The mask: comes off
100 The lake: is calm`);
path('horror', 'cosmic_horror', 'Cosmic horror', 'It is very old, and has not noticed us', 'W2 I1', `
0 A paper: left by a colleague
18 It fits: with something it should not
36 The place: angles, salt
54 The dreams: are the same dream
72 It is true: and always was
90 A glimpse: enough
100 The account: ends in the middle`);
path('horror', 'body_horror', 'It is in me', 'A bite, a cure, a change', 'E1', `
0 A small wound: nothing
15 Better than before: strength, hunger
32 A symptom: hidden
50 It speaks: or they do
66 The one who loves them: sees
84 What must be done: while there is somebody left to ask
100 What walks out: of the room`);
path('horror', 'elevated_grief', 'Grief as a monster', 'It came after the funeral', 'E2 I1', `
0 The funeral: and what was not said there
18 Something moves in: with the silence
36 It has the face: of the one who died
54 Nobody else sees it: they see somebody not coping
72 It is fed: that is how it lives
90 It is looked at: and named
100 It stays: smaller, in the cellar, with a bowl`);
path('horror', 'outbreak', 'Outbreak', 'First the news, then the street, then the door', 'P1 T1', `
0 A cough: on a train
14 It is under control: says somebody
28 The street: empty, then not
44 A safe place: with people in it
60 The people: are the danger
76 One is infected: and hides it
92 Out: with fewer
100 A signal: from somewhere`);

// ---- far places ----

shape('adventure', 'Adventure', 'From one scrape to a bigger one, with wonders between', 'P2 W3 H4',
  '0: all6-15 P2 | 40: all8-18 P2 T2 W1 | 70: all9-20 T3 P2 W1 | 92: all13-27 T4 P4 S1 | 100: all5-14 C1 E2', `
0 Already in trouble: a small one, for practice
14 The map: or whatever it is this time
32 Out of the known: with the wrong company
52 The place: more than was promised
70 Robbed of it: by somebody quicker
90 The chase: across all of it
100 Home: with less gold and more to tell`);
path('adventure', 'treasure_hunt', 'Treasure hunt', 'A map, a riddle, a rival', 'M2', `
0 The first clue: in a dead man's coat
18 The first riddle: solved in a bad place
35 The rival: is better paid
52 The clue was wrong: or read wrong
68 The company sells out: one of them
86 The chamber: and its last joke
100 What the treasure was: and who keeps it`);
path('adventure', 'chosen_one_path', 'The chosen one', 'A farm, a sword, a prophecy with a mistake in it', 'W1', `
0 Nobody in particular: on purpose
12 The sign: and those who come for it
28 The teacher: is not what was hoped for
46 The gift: it frightens them
62 The prophecy: read again
78 The teacher falls: they are not ready
92 The choice: not the one foretold
100 What it means to be chosen: decided by them`);
path('adventure', 'progression', 'Progression', 'Ranks, trials, a breakthrough, a higher ceiling', 'P1 W1', `
0 The lowest rank: and a reason to climb
10 The rules: and one that others overlook
24 First breakthrough: it hurts
40 The academy or the dungeon: rivals
56 The tournament: seen by somebody important
72 A wall: nothing works
88 Second breakthrough: another way entirely
95 The strong one: beaten, narrowly
100 The next realm: there they are at the bottom again`);
path('adventure', 'second_life', 'A second life', 'Reborn, sent back or woken as the villainess, knowing how the story goes', 'H1 S1', `
0 How it ended: badly
8 Awake: earlier, or as somebody else
20 The list: of what must not happen
36 The first change: it works
52 It changes back: another way
66 Those who were only characters: are people
80 Beyond what they know: from here on it is new
94 The old ending: comes for them
100 Their own story: the page is blank`);
path('adventure', 'monster_of_the_deep', 'Expedition', 'They were told what was down there, and went', 'D1 W2', `
0 The funding: and the true purpose
14 Descent: or departure
30 The first marvel: worth it
46 The last expedition: its camp
62 Somebody has known: all along
80 It wakes: or notices
94 Up: not all of them
100 The report: blacked out`);

shape('speculative', 'What if', 'One thing is different, and it is followed all the way', 'W2 I3 T4',
  '0: all5-14 W2 M1 | 35: all6-16 W2 I1 | 65: all9-19 T3 I2 | 88: all12-25 T3 S3 E2 | 100: all5-15 I3 E2', `
0 The difference: shown, not explained
18 Living with it: who gains and who pays
38 A flaw: in it, or in what is said of it
60 Behind it: how it came to be
85 The choice: keep it or end it
100 The world after: and what it says of ours`);
path('speculative', 'first_contact_path', 'First contact', 'They are here, and we do not know what they said', 'W2 M1', `
0 A signal: or a shadow
14 The one who is asked: because of something they know
30 In the same room: glass between
48 A word: understood, or misunderstood
64 Fingers on triggers: ours
82 What they came for: it was not that
94 The gift: has a cost to one person
100 The sky: is not empty any more`);
path('speculative', 'dystopia_path', 'Dystopia', 'Everybody is content, and it is the law', 'D1 I1', `
0 An obedient day: and one thing kept back
14 A crack: they see what is done
28 The others: underground
46 The machine: from inside
62 Caught: and offered a place in it
80 The one who paid: for them
93 The broadcast: or the bomb, or the word
100 The day after: a new flag, or a door left open`);
path('speculative', 'thinking_machine', 'The made mind', 'We built it to help', 'I2', `
0 It works: better than expected
16 A question: it was not meant to ask
34 It does something kind: without permission
50 They argue what it is: in front of it
68 It protects itself: from us
86 A test: of which of them is human
100 Off: or on, and gone`);
path('speculative', 'after_the_end', 'After the end', 'A road, a child, a tin of peaches', 'E1 D1 C1', `
0 Walking: and the rules for it
18 A house: with somebody still in it
36 Others: do they still say please?
52 The good place: a rumour
68 It costs one of them: to go on
86 The good place: is people
100 Planting: something that takes years`);
path('speculative', 'hopepunk', 'Mending the world', 'It is broken, and they are fixing it together, out of spite and love', 'C2', `
0 The broken thing: that everybody has got used to
16 One person starts: badly
34 A second pair of hands: then a kitchen
50 It is stopped: by those who like it broken
66 Nobody comes: that evening
82 Everybody comes: the next
95 It holds: for now
100 The next broken thing: and who is already there`);
path('speculative', 'multiverse', 'Other selves', 'Every road not taken, all at once', 'S1 W1 E1', `
0 This life: and what is wrong with it
12 The door: and somebody with their own face
30 Better lives: one after another
48 The worst of them: is also them
66 It is coming apart: because of them
84 The life they would keep: is the first
100 This life: done differently, by a finger's breadth`);

// ---- people ----

shape('character', 'A life', 'What changes is a person', 'I2 E2 H5',
  '0: all3-11 I1 | 35: all5-13 E2 I1 | 65: all6-15 E3 T1 I1 | 88: all8-19 E4 I2 | 100: all4-13 I3 E2', `
0 As they are: and what they say about it
22 A disturbance: they handle it as they always do
45 It does not work: this time
68 What it is really about: older than this
88 A different act: small, and very hard
100 As they are: now`);
path('character', 'coming_of_age', 'Coming of age', 'One summer, one school, one year', 'H1 C1', `
0 The last day: of being a child, unnoticed
15 New people: older, or freer
32 First times: funny and awful
50 The secret: of a grown-up
66 A friend: is left behind
82 Something that cannot be undone: a death, a move, a word
94 They decide something: alone
100 September: the same street`);
path('character', 'dark_academia', 'Dark academia', 'Beautiful minds, a small circle, a body', 'M1 D1', `
0 It is already done: said in the first line
12 Admitted: to the place, then to the circle
28 The teacher: and the idea
44 The night: that went too far
58 One of them knows: and hints
72 It is done again: more easily
88 The circle breaks: each saves himself
100 Years after: they still dream of it`);
path('character', 'redemption', 'Redemption', 'Somebody who did it, and what they do next', 'E1', `
0 What they did: they do not speak of it
16 A second person: who does not know
34 Of use: for the first time in years
50 The past: arrives by name
66 They run: it is what they do
82 They come back: knowing what it will cost
94 The debt: paid in the only coin
100 Forgiven: or not, and lighter`);
path('character', 'fall_into_dark', 'Fall into darkness', 'A good person, one reasonable step at a time', 'T1 D1', `
0 Decent: and slighted
15 A reason: anyone would understand
32 They are good at it: that is the trouble
50 The first who dies: by not helping
66 Those at home: are told something else
82 No reason left: they like it
95 The one who loved them: at the other end of it
100 Crowned: in an empty room`);
path('character', 'family_saga_path', 'Generations', 'A house, three generations and what nobody says', 'E1 I1', `
0 The founding: a crossing, a purchase, a lie
18 The children: of that lie
36 A war, a crash, a birth: history comes in
52 The one who leaves: and is not named
68 The grandchildren: ask
84 The funeral: everybody
100 The house: sold, or lived in by somebody new`);
path('character', 'underdog_sport', 'Underdog', 'A team, a coach, a season', 'P1 C1 H1', `
0 Losing: they are used to it
14 The new one: coach or player
30 Training: hated, then not
46 The first win: ugly
60 The star walks out: or is hurt
76 Why they play: said in a locker room
92 The final: the last minute
100 The score: matters less than what they do next`);
path('character', 'marriage_story', 'A marriage', 'Two people, from inside, over time', 'I1 R1', `
0 Breakfast: they know each other's cups
20 A small unkindness: noted
38 How it began: and what each gave up
55 The conversation: that says too much
72 Apart: learning the shops again
90 A kindness: with nothing to gain
100 Two cups: or one`);
path('character', 'immigrant_story', 'Between two homes', 'Leaving is quick, and arriving takes a lifetime', 'E1 H1', `
0 The suitcase: what goes in it
15 The first winter: words fail
32 Work: below what they were
48 The child: translates
64 Home calls: and somebody is ill, or gone
82 Back: a guest in both places
100 A dish: made with what there is here`);

shape('comedy', 'Comedy', 'It gets worse, faster, until everybody is in the same room', 'H1 C4',
  '0: all5-14 H2 | 40: all7-17 H3 P1 | 75: all9-20 H3 P2 T1 | 92: all12-26 H4 P3 S2 | 100: all5-15 H1 C2 E1', `
0 Somebody who is wrong about themselves: happily
15 A small lie: or a small wish
38 It needs another: and another person
60 It has become a system: with parts
85 All the parts in one room: with a cake
100 The truth: nobody minds as much as was feared`);
path('comedy', 'farce_path', 'Farce', 'Four doors and a trousers problem', 'P2', `
0 Two appointments: at the same time
15 The first door: just closed
35 The wrong name: used, and now kept
55 The authority: arrives early
75 Everybody is somebody else: at speed
92 All doors open: at once
100 Somebody asks a simple question: and it is answered`);
path('comedy', 'satire_path', 'Satire', 'An honest person in a place that has gone mad politely', 'I2', `
0 The first day: how nice everybody is
18 The policy: explained
38 They comply: and are promoted
56 They object: and are promoted
76 The consequence: is given a name and a logo
92 They tell the truth: it is applauded
100 The second day: of somebody else`);
path('comedy', 'comedy_of_errors', 'Comedy of errors', 'Twins, letters, disguises, weddings', 'R1', `
0 A shipwreck: or something like it
18 Taken for another: it has advantages
38 The wrong one falls in love: with the wrong one
58 Blamed: for what the other did
78 Night: in a garden, everybody hidden
94 Side by side: they look at each other
100 Weddings: more than expected`);
path('comedy', 'road_trip', 'Road trip', 'Two who cannot stand each other, and eleven hundred miles', 'C1', `
0 It has to be there by Friday: and there is one car
14 The first quarrel: music
30 The breakdown: and who stops
46 A night: a song, a confession
62 The detour: that one of them needed
78 Said and meant: one gets out
93 The last stretch: by other means
100 There: the thing itself hardly matters`);

// ---- episodes and serials ----

shape('steady', 'Even keel', 'The same demand on every scene, for episodes and comedies', 'S4 H3 E3',
  '0: all6-16 | 100: all6-16', `
0 The hook: today's trouble
30 It gets worse: because of who they are
60 The wrong way: tried
85 The right way: found, by the least likely
100 As before: nearly`);
path('steady', 'sitcom_episode', 'Sitcom episode', 'An A story, a B story and a last joke', 'H3 P1', `
0 Cold open: a joke that has nothing to do with it
10 The A story: somebody wants something silly very much
18 The B story: two others, something sillier
45 The act break: it cannot get worse
70 The two stories meet: it can
90 The talk: brief, and undercut
100 The tag: one more joke`);
path('steady', 'drama_episode', 'Hour of drama', 'A teaser, five acts and a hook for next week', 'T2 P1', `
0 Teaser: something that must be explained
12 Act one: the case or the crisis
28 Act two: the obvious answer is wrong
45 Act three: it touches one of our own
62 Act four: a line is crossed
82 Act five: closed, at a cost
100 The last shot: next week`);
path('steady', 'web_serial', 'Web serial', 'Every chapter ends on something, for as long as it takes', 'P2 M1', `
0 The premise: in one page
10 The first hook: they will click
25 A small victory: often
40 A larger world: opens
55 The arc's enemy: named
75 The arc's low: for one chapter, no longer
90 The arc's payoff: bigger than promised
100 The next arc: already begun`);
path('steady', 'vertical_drama', 'Vertical drama', 'A minute an episode, a slap or a secret in each', 'S2 T2 P2', `
0 Humiliated: in the first ten seconds
8 The secret: they are more than they seem
20 The one who is cold to them: is watching
35 A slap returned: before everybody
50 The contract, the baby, the twin: it comes out
65 The rival's trap: works
80 Who they really are: the room goes silent
94 Begged for: by those who laughed
100 Taken back: or not`);
path('steady', 'limited_series', 'Limited series', 'Six or eight parts, each with its own question', 'M2', `
0 Part one: the event, and everybody around it
17 Part two: who they were before
33 Part three: the first suspicion falls
50 Part four: one person's hour, apart from the rest
67 Part five: what we thought is wrong
84 Part six: they turn on each other
100 The last part: what it cost to know`);
path('steady', 'pilot', 'Pilot', 'Begin a story that could go on for years', 'M1 P1 S1', `
0 The world: in one striking scene
12 The way in: somebody new, or somebody coming back
30 Everybody at once: each in one stroke
50 This week's trouble: shows what the series is
75 The choice: that makes them stay
92 The larger question: opens
100 The last image: of episode one, and of the show`);
path('steady', 'audio_drama', 'Audio drama', 'Heard, not seen: a voice, a room, a sound that should not be there', 'M1 D1', `
0 A recording begins: who, where, when
15 The sound: explained
35 Another voice: far off
55 The recorder is found out: or left running
80 Only sound: no words
100 The recording ends: not by them`);

shape('short', 'Short form', 'One change, few people, no room to waste', 'E2 I2',
  '0: all6-16 M1 | 50: all8-18 T2 | 85: all10-24 S2 E3 | 100: all6-18 I2 E2', `
0 Late in: the story has started without us
30 What somebody wants: and what is in the way
65 The turn: one
100 Early out: before it is explained`);
path('short', 'flash', 'Flash fiction', 'A page, and the rest under it', 'I1', `
0 One image: exact
45 It tilts: a word does it
100 The last line: opens the door on the way out`);
path('short', 'twist_ending', 'Twist in the tail', 'The last page changes the first', 'S2 M1', `
0 A situation: we think we know
35 Details: every one of them true
70 Relief: too early
94 The turn: one sentence
100 Read it again: it was all there`);
path('short', 'ten_minute_play', 'Ten-minute play', 'Two people, one place, one thing neither will say', 'T1', `
0 In the middle: of a quarrel about something else
20 The object: on the table
45 The first truth: it was not needed
70 The second: it was
100 The light goes: with one of them still there`);
path('short', 'fable', 'Fable', 'Three times, and the third is different', 'W1 I1', `
0 Once: and a wish
25 The first time: greed
50 The second: cleverness
75 The third: kindness, or folly
100 And so: it is told to this day`);
path('short', 'novella', 'Novella', 'One line, unbroken, longer than a breath', 'E1', `
0 A person: and a pressure
22 It tightens: no second plot to escape into
50 The act: that divides it
75 What follows: from that and nothing else
100 The end: which was in the beginning`);

export const SHAPES: ReadonlyMap<string, Shape> = SHAPES_BY_ID;
