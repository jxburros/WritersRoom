# STEEP — Record ids (world plan)

Every record the world planner put into Writers Room with put_records (actor coordinator). Ids never change; link to them by id. Statuses are accepted unless marked (planned events have status planned). Names are as of writing; get_records gives the current state.

## Conventions

- **Project** id `project`: title Steep, brief = outline logline + synopsis, audience YA, genre YA paranormal romance, POV first person past, length 96,000 (min 90,000, max 102,000), world kind `altered`, narrator `n-cody`. **Book** `book1` renamed "Steep", narrator `n-cody`. Voice and quality settings untouched (they are the author's).
- **Time**: `time.start` on events is a number of **days from Wed. Aug 30, 2006 (= 0)**, the first day of senior year (Ch 1). Backstory is negative (Danny's death, Oct 16, 2004 = -683). Labor Day cup, Sat. Sept 2, 2006 = 3. Use the same unit for scene times.
- **revealAfter** (the reader is not told before this scene): sec-cody, sec-binding, sec-mona = ch23s2; sec-dry = ch23s1; sec-russ = ch24s1; sec-hiram = ch27s3. Each secret has plot {question, answer} for the reader panel.
- Clues, motifs, secrets, threads, subplots, promises and the narrator have `scanName: false`, so the name scanner won't hunt their names in prose. Connect passages to them explicitly (sets_up / advances / pays_off / echoes).
- Common words used as aliases are marked `common` (the works, the crew, spring house, kiln cellars, soft water...). "Weller" and "Amburgey" are shared surnames; the scanner will ask who is meant.
- Tracked items (continuity ITEM-02): it-ledger, it-no3-cup, it-tin, it-photo, it-kettle-1958, it-percolator, it-danny-watch, it-polaroid. Starting places for it-photo and it-tin are set by ev-mona-leaves (leaves: place pl-weller-house).
- Planned page events are attached to scenes: ev-labor-day-cup ch2s2, ev-drill-breaks (offstage, during ch22s3), ev-reveal ch23s2, ev-russ-confesses ch24s1, ev-return-cup ch27s2, ev-town-forgets ch28s1, ev-third-cup ch30s3. Promises carry plot.from/by scenes (pr-hook-cup ch2s2 -> ch27s2; pr-no-thank-you ch7s3 -> ch23s2; pr-ledger-yet ch6s2 -> ch25s3; pr-say-it-again ch15s4 -> ch29s4; th-keeps-house from ch16s3, never resolved).

## Narrator

| id | name | kind |
|---|---|---|
| `n-cody` | Cody Weller, narrating | narrator |

## People

| id | name | kind |
|---|---|---|
| `p-brittani` | Brittani Kuhn | person |
| `p-brock` | Brock Hensley | person |
| `p-cody` | Cody Weller | person |
| `p-danny` | Danny Amburgey | person |
| `p-daugherty` | Mrs. Daugherty | person |
| `p-denise` | Denise Amburgey | person |
| `p-dez` | Dez Toliver | person |
| `p-dez-dad` | Mr. Toliver | person |
| `p-dry` | Hiram Vane (the Dry) | person |
| `p-fern` | Fern Saylor | person |
| `p-gilliland` | Warren Gilliland | person |
| `p-jolene` | Jolene Fitch | person |
| `p-kyle` | Kyle Spangler | person |
| `p-lacey` | Jim Lacey | person |
| `p-lyle` | Lyle Amburgey | person |
| `p-mona` | Mona Weller | person |
| `p-petey` | Petey Bausch | person |
| `p-russ` | Russ Weller | person |
| `p-strunk` | Dale Strunk | person |
| `p-sturgill` | Ashley Sturgill | person |
| `p-tackett` | Brandon Tackett | person |
| `p-teague` | Mr. Teague | person |
| `p-verna` | Verna Amburgey | person |
| `p-vogel` | Amanda Vogel | person |
| `p-whitt` | Jason Whitt | person |

## Groups

| id | name | kind |
|---|---|---|
| `g-amburgeys` | the Amburgeys | group |
| `g-boosters` | the swim boosters | group |
| `g-crew` | the crew | group |
| `g-dusties` | the dusties | group |
| `g-fusion` | FUSION | group |
| `g-kilnmen` | Carrick Ferry Kilnmen swim team | group |
| `g-pruitt` | the Pruitt twins | group |
| `g-riverworks` | Gilliland Riverworks | group |

## Places

| id | name | kind |
|---|---|---|
| `pl-carrick-ferry` | Carrick Ferry | place |
| `pl-cfhs` | Carrick Ferry High School | place |
| `pl-dez-house` | Dez's house | place |
| `pl-drill-pad` | the Riverworks drill pad | place |
| `pl-dunham` | Dunham Natatorium | place |
| `pl-fellowship-hall` | the fellowship hall | place |
| `pl-floodwall` | the floodwall | place |
| `pl-front-street` | Front Street | place |
| `pl-kiln-cellars` | the kiln cellars | place |
| `pl-kiln3` | Kiln 3 | place |
| `pl-kroger` | Kroger | place |
| `pl-library` | Carrick Ferry Public Library | place |
| `pl-lick-run` | Lick Run cave mouth | place |
| `pl-mall` | the regional mall | place |
| `pl-methodist` | First United Methodist Church | place |
| `pl-napa` | NAPA on Second Street | place |
| `pl-ninebark` | Ninebark Hill Cemetery | place |
| `pl-ohio-river` | Ohio River | place |
| `pl-pie-plate` | The Pie Plate | place |
| `pl-prentice` | Prentice Bridge | place |
| `pl-route-52` | Route 52 | place |
| `pl-slip-house` | the slip house | place |
| `pl-sonic` | Sonic on Route 52 | place |
| `pl-spring-house` | the spring house | place |
| `pl-sulphur-lick` | Sulphur Lick Springs Hotel ruin | place |
| `pl-sycamore` | the white sycamore | place |
| `pl-tanyard` | Tanyard Street | place |
| `pl-tea-room` | Riverworks Tea Room | place |
| `pl-teagues` | Teague's Marathon | place |
| `pl-verna-house` | Verna's house | place |
| `pl-verna-kitchen` | Verna's kitchen | place |
| `pl-vfw` | VFW Post 6112 | place |
| `pl-water-tower` | the water tower | place |
| `pl-weller-house` | the Weller house | place |
| `pl-works` | Tullis & Vane works | place |

## Systems (how the world works)

| id | name | kind |
|---|---|---|
| `sys-belief` | what Carrick Ferry holds true | system |
| `sys-everyday` | an ordinary day in Carrick Ferry | system |
| `sys-guest-law` | taking a cup | system |
| `sys-hard-water` | the hard water | system |
| `sys-history` | what Carrick Ferry has forgotten | system |
| `sys-keeping` | keeping | system |
| `sys-money` | what things cost in Carrick Ferry | system |
| `sys-power` | who runs Carrick Ferry | system |
| `sys-slipping` | slipping and the thirst | system |
| `sys-soft-water` | the soft water | system |
| `sys-steeping` | steeping | system |

## Secrets (visibility secret; revealAfter set)

| id | name | kind |
|---|---|---|
| `sec-binding` | The Labor Day cup bound Cody to Gilliland | secret |
| `sec-cody` | Cody is half of the soft water | secret |
| `sec-dry` | Warren Gilliland is the Dry | secret |
| `sec-hiram` | The Dry was Hiram Vane | secret |
| `sec-mona` | Mona was a daughter of the soft water, and she is the lid | secret |
| `sec-russ` | Russ remembers Mona and has hidden her | secret |

## Clues (parent: sec-cody; cl-01..15 numbered, lk-* supplementary leaks)

| id | name | kind |
|---|---|---|
| `cl-01` | Clue 1: he can't picture his mother's face | clue |
| `cl-02` | Clue 2: a teammate retells his worst moment wrong | clue |
| `cl-03` | Clue 3: teachers blank on 'Weller' | clue |
| `cl-04` | Clue 4: his hair is whiter than anyone's in the same chlorine | clue |
| `cl-05` | Clue 5: Russ replaces the sweet-tea gallon before it's empty | clue |
| `cl-06` | Clue 6: his breath-hold is written off as stopwatch error | clue |
| `cl-07` | Clue 7: no kindergarten school photo | clue |
| `cl-08` | Clue 8: unsweetened tea gives him a headache and a woman's hand on a kettle | clue |
| `cl-09` | Clue 9: 'Mona's boy,' then a blank | clue |
| `cl-10` | Clue 10: he instinctively refuses the booster's cup, and the booster is put out | clue |
| `cl-11` | Clue 11: nobody is ever caught when Cody tags along | clue |
| `cl-12` | Clue 12: the white sycamore makes him cry | clue |
| `cl-13` | Clue 13: his mixtape for Lyle comes out blank in places | clue |
| `cl-14` | Clue 14: the high-water photo of a pale woman and a toddler | clue |
| `cl-15` | Clue 15: Lyle is the first person to remember his embarrassment the next day | clue |
| `lk-cold-mug` | Leak: Russ's cold morning mug | clue |
| `lk-cup-face-down` | Leak: Verna turns his cup face down | clue |
| `lk-dont-take-cup` | Leak: 'Don't take a cup from that man' | clue |
| `lk-fog` | Leak: fog at Cody's ankles | clue |
| `lk-kyle-river` | Leak: Kyle's Lick Run memory | clue |
| `lk-mud` | Leak: pale creek mud in the Corolla | clue |
| `lk-pool-warm` | Leak: the pool's always warm | clue |
| `lk-river-sleep` | Leak: he sleeps badly near the river | clue |
| `lk-russ-verna` | Leak: Russ and Verna recognise each other | clue |
| `lk-strunk-mom` | Leak: Strunk's 'your mom would be proud' | clue |
| `lk-sugar-taste` | Leak: he loses the taste of sugar | clue |
| `lk-sun-tea` | Leak: the sun-tea memory | clue |

## Items

| id | name | kind |
|---|---|---|
| `it-captain-key` | Cody's captain's key | item |
| `it-corolla` | Cody's Corolla | item |
| `it-danny-watch` | Danny's watch | item |
| `it-kettle-1958` | Verna's 1958 kettle | item |
| `it-ledger` | THE LEDGER | item |
| `it-mixtape-cody` | Cody's mixtape for Lyle | item |
| `it-mixtape-lyle` | Lyle's mixtape for Cody | item |
| `it-new-kettle` | the Kroger kettle | item |
| `it-no3-cup` | the T&V No. 3 cup | item |
| `it-notebooks` | Lyle's notebooks | item |
| `it-percolator` | the church percolator | item |
| `it-photo` | the photo in the coffee can | item |
| `it-pitcher` | Gilliland's cut-glass pitcher | item |
| `it-pocket-watch` | Gilliland's pocket watch | item |
| `it-polaroid` | the Polaroid of Cody asleep | item |
| `it-prism` | Jolene's Geo Prizm | item |
| `it-strainer` | Verna's mesh strainer | item |
| `it-tin` | Mona's tea tin | item |
| `it-tv-teapot` | Verna's Tullis & Vane teapot | item |
| `it-tv-white-pot` | Verna's white Tullis & Vane pot (unused, on the fridge; it-tv-teapot is the brown pot she brews in, with the Ohio crack) | item |

## Motifs (tea)

| id | name | kind |
|---|---|---|
| `m-black-tea` | Motif: Lyle's black tea | motif |
| `m-chamomile` | Motif: chamomile | motif |
| `m-cold-mug` | Motif: Russ's cold mug | motif |
| `m-cold-tea` | Motif: tea gone cold | motif |
| `m-cup-binds` | Motif: the cup that binds | motif |
| `m-kettle` | Motif: the kettle | motif |
| `m-leaves` | Motif: leaves in the cup | motif |
| `m-no3-cup` | Motif: the T&V No. 3 cup | motif |
| `m-steeping` | Motif: steeping | motif |
| `m-strainer` | Motif: the strainer | motif |
| `m-sugar-packets` | Motif: sugar packets | motif |
| `m-sun-tea` | Motif: sun tea | motif |
| `m-sweet-tea` | Motif: Cody's sweet tea | motif |
| `m-teabag-string` | Motif: the teabag string | motif |
| `m-third-cup` | Motif: the extra cup / the third cup | motif |
| `m-tin` | Motif: Mona's tea tin | motif |

## Arcs

| id | name | kind |
|---|---|---|
| `arc-cody` | Cody: to be known | arc |
| `arc-romance` | Cody and Lyle | arc |

## Threads

| id | name | kind |
|---|---|---|
| `th-keeps-house` | The one who keeps house | thread |
| `th-sequel` | Open sequel threads | thread |
| `th-slipping` | The kept names are slipping | thread |

## Promises

| id | name | kind |
|---|---|---|
| `pr-hook-cup` | The Gilliland hook cup | promise |
| `pr-ledger-yet` | 'Should we put him in the ledger?' | promise |
| `pr-no-thank-you` | No thank you | promise |
| `pr-say-it-again` | 'Say it again' | promise |

## Subplots

| id | name | kind |
|---|---|---|
| `sp-brittani` | Brittani: seen | subplot |
| `sp-brock` | Brock: rendered human | subplot |
| `sp-dez` | Dez: how are you, actually | subplot |
| `sp-fern` | Fern: the letter | subplot |
| `sp-jolene` | Jolene: the Cody she waited for | subplot |
| `sp-kyle` | Kyle: the river memory | subplot |
| `sp-lacey` | Pastor Lacey: the pawn | subplot |
| `sp-petey` | Petey: the kept captain | subplot |
| `sp-russ` | Russ: what he kept | subplot |
| `sp-strunk` | Coach Strunk: red herring | subplot |
| `sp-verna` | Verna: what she knew | subplot |

## Events (backstory and key planned page events)

| id | title | status |
|---|---|---|
| `ev-cody-born` | Cody is born | accepted |
| `ev-crew-keeping` | The crew starts keeping | accepted |
| `ev-danny-dies` | Danny dies on Route 52 | accepted |
| `ev-drill-breaks` | The drill breaks into the soft water | planned |
| `ev-dunham-built` | Dunham Natatorium built | accepted |
| `ev-false-start` | The districts relay false start | accepted |
| `ev-fish-fry` | Mona takes Russ's cup at the fish fry | accepted |
| `ev-flood-photo` | The 1991 high-water photo | accepted |
| `ev-gilliland-hollowed` | The Dry takes Warren Gilliland | accepted |
| `ev-grandfather-river` | Lyle's grandfather walks into the river | accepted |
| `ev-hiram-drowns` | Hiram Vane refuses both springs and drowns | accepted |
| `ev-jolene-told` | Cody comes out to Jolene | accepted |
| `ev-labor-day-cup` | The Labor Day cup | planned |
| `ev-lick-run` | Cody under at Lick Run | accepted |
| `ev-lyle-pantsed` | Lyle pantsed at the pool | accepted |
| `ev-mona-leaves` | Mona steeps herself out and goes down | accepted |
| `ev-return-cup` | Cody returns the cup | planned |
| `ev-reveal` | Gilliland names Cody | planned |
| `ev-river-poisoned` | The Gillilands' works poisons the river | accepted |
| `ev-russ-confesses` | Russ tells everything | planned |
| `ev-spring-house-locked` | Spring house padlocked | accepted |
| `ev-strunk-wife` | Strunk scatters his wife's ashes | accepted |
| `ev-third-cup` | The third cup | planned |
| `ev-town-forgets` | The town forgets Cody | planned |
| `ev-tv-founded` | Tullis & Vane Pottery Co. founded | accepted |
| `ev-works-close` | The works closes | accepted |

## Relationships (starting state, one direction each)

| id | from | to | dimension |
|---|---|---|---|
| `r-brock-cody` | undefined | undefined | undefined |
| `r-cody-jolene` | undefined | undefined | undefined |
| `r-cody-kyle` | undefined | undefined | undefined |
| `r-cody-lyle` | undefined | undefined | undefined |
| `r-cody-russ` | undefined | undefined | undefined |
| `r-crew-cody` | undefined | undefined | undefined |
| `r-gilliland-cody` | undefined | undefined | undefined |
| `r-jolene-cody` | undefined | undefined | undefined |
| `r-kyle-cody` | undefined | undefined | undefined |
| `r-lyle-cody` | undefined | undefined | undefined |
| `r-lyle-verna` | undefined | undefined | undefined |
| `r-petey-cody` | undefined | undefined | undefined |
| `r-russ-cody` | undefined | undefined | undefined |
| `r-russ-mona` | undefined | undefined | undefined |
| `r-russ-verna` | undefined | undefined | undefined |
| `r-verna-cody` | undefined | undefined | undefined |

## Facts (stable, perspective world)

| id | subject | predicate |
|---|---|---|
| `f-cody-hair` | p-cody | hair |
| `f-cody-room114` | p-cody | homeroom |
| `f-cody-screen` | p-cody | AIM screen name |
| `f-danny-watch` | it-danny-watch | runs |
| `f-dunham-well` | pl-dunham | water source |
| `f-lyle-screen` | p-lyle | AIM/LiveJournal name |
| `f-spring-house-never-freezes` | pl-spring-house | seep |
| `f-teagues-price` | pl-teagues | gallon price |
| `f-team-colors` | pl-cfhs | colors |
| `f-verna-calendar` | pl-verna-kitchen | calendar |
| `f-verna-kettle` | it-kettle-1958 | since |
| `f-waters-meet` | pl-kiln-cellars | springs |

## Planned events, planner 2 (arcs ch 10-30, th-slipping, sp-russ, six subplots)

Status planned. Page events have a scene; offstage ones have during and learned. Scenes from ch 9 on require each page event with a warning-level event_occurs item in their contract (id `event_occurs-<event id>`).

| id | scene | where | threads | title |
|---|---|---|---|---|
| `ev-petey-idol` | s3 | page | sp-petey | Petey idolizes his captain |
| `ev-russ-burnt-burger` | ch2s3 | page | sp-russ | Russ burns one on purpose |
| `ev-petey-tells-crew` | ch3s1 | offstage (learned ch3s2) | sp-petey | Petey tells the crew about his captain |
| `ev-brit-rawr` | ch3s2 | page | sp-brittani | "Rawr. Ironically." |
| `ev-petey-cd` | ch4s3 | page | sp-petey | Petey hands over the crew's CD |
| `ev-russ-two-gallons` | ch4s4 | page | sp-russ | Russ replaces the gallon before it is empty |
| `ev-russ-tell-russ` | ch6s1 | page | sp-russ | "Tell Russ." |
| `ev-petey-thursday` | ch6s2 | page | sp-petey | Petey drags Cody to a Thursday thing |
| `ev-dez-deflectors` | ch6s2 | page | sp-dez | Deflector recognises deflector |
| `ev-fern-nobody` | ch6s3 | page | sp-fern | "Now she has us." |
| `ev-brit-ledger-yet` | ch6s3 | page | sp-brittani | "Should we put him in the ledger?" |
| `ev-brit-dare` | ch7s2 | page | sp-brittani | Brittani's homecoming dare |
| `ev-lacey-water-table` | ch7s3 | page | sp-lacey | Pastor Lacey's free Riverworks table |
| `ev-verna-no-thank-you` | ch7s3 | page | sp-verna | Verna says "No thank you" |
| `ev-russ-morning-mug` | ch7s4 | offstage (learned never) | sp-russ | Russ makes the morning mug |
| `ev-petey-ankle` | ch8s1 | page | sp-petey | Petey sprains his ankle on the slag |
| `ev-verna-wraps` | ch8s2 | page | sp-verna, sp-petey | Verna knows him and wraps the ankle |
| `ev-verna-watches` | ch8s3 | page | sp-verna | Verna pours and watches |
| `ev-verna-start` | ch8s4 | page | sp-verna | "We start where we are." |
| `ev-slip-faded` | ch9s1 | page | th-slipping, sp-fern | A kept name fades off the page |
| `ev-dez-taxonomy` | ch9s1 | page | sp-dez | Dez ranks the town's ghost stories |
| `ev-petey-third-voice` | ch9s1 | page | sp-petey | Petey reads a third voice on his crutch |
| `ev-petey-screen-name` | ch9s1 | offstage (learned ch10s4) | sp-petey | Petey passes Cody Lyle's screen name |
| `ev-slip-dusty` | ch9s2 | page | th-slipping | A dusty in Kiln 3's mouth |
| `ev-russ-boy` | ch9s3 | page | sp-russ | "Russ's boy." |
| `ev-russ-pie-plate` | ch10s1 | page | sp-russ | Russ leaves before the change comes |
| `ev-arc-asks-name` | ch10s2 | page | arc-cody, sp-russ | Cody asks his mother's name and doesn't hear it |
| `ev-russ-garage` | ch10s3 | page | sp-russ | Russ in the garage with the door down |
| `ev-arc-aim` | ch10s4 | page | arc-romance | Three lines on AIM |
| `ev-slip-base-camp` | ch11s1 | page | th-slipping, sp-verna | The war room moves to Verna's table |
| `ev-brit-myspace` | ch11s1 | page | sp-brittani | A MySpace profile for the Ledger |
| `ev-fern-hands-ledger` | ch11s1 | page | sp-fern | Fern hands Cody the Ledger |
| `ev-petey-base-camp` | ch11s1 | page | sp-petey | Petey at base camp |
| `ev-arc-six-inches` | ch11s1 | page | arc-romance | Six inches |
| `ev-arc-second-cup` | ch11s2 | page | arc-cody, arc-romance | The second cup, hot and black |
| `ev-verna-turned-cup` | ch11s2 | page | sp-verna | Verna turns his cup face down |
| `ev-arc-cassette` | ch11s3 | page | arc-romance | SIDE A / SIDE B |
| `ev-brit-charm` | ch12s1 | page | sp-brittani | "You're, like, a good-luck charm." |
| `ev-dez-pops` | ch12s2 | page | sp-dez, arc-cody | Dez makes his dad laugh |
| `ev-arc-polaroid` | ch12s2 | page | arc-romance | The Polaroid of Cody asleep |
| `ev-arc-easy` | ch12s3 | page | arc-romance | "You're easy to be around." |
| `ev-dez-layoff` | - | backstory (learned ch21s3) | sp-dez | Mr. Toliver laid off from AK Steel |
| `ev-russ-gallon-again` | ch13s1 | offstage (learned never) | sp-russ | The gallon refilled again |
| `ev-slip-sweep` | ch13s2 | page | th-slipping | A Halloween reading for the slipping names |
| `ev-arc-flashlight` | ch13s3 | page | arc-cody, arc-romance | The flashlight held steady; the cuff |
| `ev-fern-danny` | ch13s3 | page | sp-fern | Fern's voice on Danny's name |
| `ev-dez-whistle` | ch13s4 | page | sp-dez | "The thirsty man has a whistle." |
| `ev-slip-bottles` | ch13s4 | page | th-slipping | Riverworks bottles to the deputies |
| `ev-slip-history` | ch14s1 | page | th-slipping | The works' history nobody remembers |
| `ev-arc-knees` | ch14s1 | page | arc-romance | Knees under the table |
| `ev-brit-election` | ch14s1 | page | sp-brittani | Brittani live-narrates the election |
| `ev-dez-strickland` | ch14s1 | page | sp-dez | Dez on Strickland |
| `ev-fern-letter` | ch14s2 | page | sp-fern | "I got a letter." |
| `ev-arc-covers` | ch14s3 | page | arc-romance | Lyle covers what he writes |
| `ev-slip-signature` | ch14s3 | page | th-slipping | The same signature, forty years apart |
| `ev-petey-cleared` | ch15s1 | offstage (learned never) | sp-petey | Petey back in the water |
| `ev-lacey-retreat` | ch15s1 | offstage (learned ch17s1) | sp-lacey, sp-kyle | Pastor Lacey's Fresh Start retreat |
| `ev-arc-first-no` | ch15s2 | page | arc-cody | "No thanks, I'm good." |
| `ev-russ-troy-smith` | ch15s3 | page | sp-russ | Russ's longest speech |
| `ev-arc-say-it` | ch15s4 | page | arc-cody, arc-romance | "Say it again." |
| `ev-slip-half-inch` | ch15s4 | page | th-slipping | Half an inch lower |
| `ev-russ-leave-that` | ch16s1 | page | sp-russ | "Leave that." |
| `ev-russ-verna` | ch16s2 | page | sp-russ, sp-verna | "Russell." "Miss Verna." |
| `ev-verna-extra-cup` | ch16s3 | page | sp-verna, sp-brittani, th-keeps-house | The extra cup for the one who keeps house |
| `ev-petey-grace` | ch16s3 | page | sp-petey | Petey's grace |
| `ev-arc-collar` | ch16s3 | page | arc-romance | Foot under the table; the collar |
| `ev-russ-dishes` | ch16s3 | page | sp-russ, sp-verna | Russ washes dishes beside Verna |
| `ev-arc-pie` | ch16s4 | page | arc-cody, sp-russ | He changes the subject on himself |
| `ev-slip-fusion` | ch17s1 | page | th-slipping, sp-lacey | The FUSION fridge full of Riverworks water |
| `ev-verna-hard-water-kyle` | ch17s1 | page | sp-verna, sp-kyle | Hard water for Kyle |
| `ev-arc-glad` | ch17s4 | page | arc-cody, arc-romance | Glad somebody wrote it down |
| `ev-dez-band` | ch17s4 | offstage (learned never) | sp-dez | The band rehearses for a show nobody booked |
| `ev-fern-pocket` | ch18s2 | offstage (learned ch21s3) | sp-fern | Fern carries the letter |
| `ev-slip-snow` | ch18s2 | page | th-slipping | The Thursday reading in the first snow |
| `ev-verna-thermos` | ch18s2 | page | sp-verna | Verna's thermos |
| `ev-arc-kiss` | ch18s2 | page | arc-cody, arc-romance | The first kiss |
| `ev-arc-laughing` | ch18s3 | page | arc-romance | Laughing downhill |
| `ev-russ-mug-midnight` | ch18s4 | page | sp-russ | Russ's mug at midnight |
| `ev-arc-secret` | ch19s1 | page | arc-romance | Off the record |
| `ev-russ-camera` | ch19s1 | page | sp-russ | "Camera broke that year." |
| `ev-arc-fight` | ch19s3 | page | arc-cody, arc-romance | The first fight |
| `ev-brit-bulletin` | ch19s4 | page | sp-brittani, th-slipping | A dead girl's name in a bulletin |
| `ev-arc-away` | ch19s4 | page | arc-romance | A Bright Eyes away message, three days |
| `ev-lacey-silent-night` | ch20s1 | page | sp-lacey | Pastor Lacey's "Silent Night" |
| `ev-russ-pew` | ch20s1 | page | sp-russ | Russ and Cody in the back pew |
| `ev-arc-no3` | ch20s3 | page | arc-romance | The No. 3 cup and the blank tape |
| `ev-verna-porch` | ch20s3 | page | sp-verna | Christmas on Verna's porch |
| `ev-arc-sugar-gone` | ch20s4 | page | arc-cody | He can't taste the sugar |
| `ev-slip-teague` | ch21s1 | page | th-slipping | Mr. Teague forgets his line |
| `ev-arc-jolene-first` | ch21s2 | page | arc-cody, arc-romance, sp-jolene | He tells Jolene about Lyle first |
| `ev-dez-actually` | ch21s3 | page | sp-dez, arc-cody | "How are you, actually?" |
| `ev-fern-envelope` | ch21s3 | page | sp-fern | The envelope at the deli |
| `ev-arc-top-row` | ch21s4 | page | arc-romance | Lyle in the top row |
| `ev-russ-sweet-tap` | ch21s4 | page | sp-russ, th-slipping | Russ pours out the sweet tap water |
| `ev-russ-driveway` | ch22s1 | page | sp-russ, arc-romance | The driveway fight |
| `ev-arc-unopened` | ch22s2 | page | arc-cody, sp-russ | The unopened gallon |
| `ev-arc-breezeway` | ch22s4 | page | arc-cody, arc-romance | Everything sticks |
| `ev-petey-captain` | ch22s4 | page | sp-petey | "You're still my captain." |
| `ev-brit-keeps-posting` | ch22s4 | offstage (learned never) | sp-brittani | Brittani keeps posting kept names |
| `ev-russ-coffee-can` | ch23s4 | page | sp-russ | The coffee can in the rafters |
| `ev-arc-engine-off` | ch23s4 | page | arc-cody, arc-romance | Tanyard Street, engine off |
| `ev-arc-bare` | ch24s2 | page | arc-cody, sp-verna | Her face; no joke comes |
| `ev-arc-breakup` | ch24s3 | page | arc-cody, arc-romance | The forgetting kind |
| `ev-verna-kettle-lift` | ch24s3 | page | sp-verna | Verna lifts the kettle |
| `ev-arc-drain` | ch25s1 | page | arc-cody | Down the drain |
| `ev-arc-card` | ch25s2 | page | arc-cody, arc-romance, sp-russ, sp-petey | Cody Weller would like to thank |
| `ev-arc-ledger` | ch25s3 | page | arc-cody, sp-brittani, sp-fern, sp-dez | CODY WELLER in the Ledger |
| `ev-arc-side-b` | ch25s4 | page | arc-romance, sp-brittani | side b |
| `ev-brit-siren` | ch26s3 | page | sp-brittani | The megaphone siren |
| `ev-fern-ink` | ch26s3 | page | sp-fern | Fern's ink freezing |
| `ev-dez-battery` | ch26s3 | page | sp-dez | Car-battery boomboxes |
| `ev-petey-kept` | ch26s3 | page | sp-petey | Petey slips and is kept |
| `ev-lacey-percolator` | ch26s3 | page | sp-lacey | Pastor Lacey carries the percolator |
| `ev-verna-percolator` | ch26s3 | page | sp-verna | The 1958 kettle cracks |
| `ev-arc-truce` | ch26s4 | page | arc-romance, arc-cody | The truce in the cave mouth |
| `ev-arc-tether` | ch27s3 | page | arc-cody, arc-romance | The tether, and Danny's edge |
| `ev-arc-mona-face` | ch27s4 | page | arc-cody | His mother's face underwater |
| `ev-petey-diagram` | ch28s1 | page | sp-petey | Petey's laminated diagram |
| `ev-verna-cold-kitchen` | ch28s2 | page | sp-verna | Verna's cold kitchen |
| `ev-arc-shoulders` | ch28s3 | page | arc-cody | "You've got a swimmer's shoulders." |
| `ev-arc-swing` | ch28s4 | page | arc-romance | Asleep on his shoulder |
| `ev-arc-hi` | ch29s1 | page | arc-cody | "Hi, I'm Cody." |
| `ev-petey-future` | ch29s1 | page | sp-petey | A future captain |
| `ev-dez-vfw` | ch29s2 | page | sp-dez | The first VFW show |
| `ev-fern-travels` | ch29s2 | page | sp-fern | The Ledger can travel |
| `ev-brit-11000` | ch29s2 | page | sp-brittani | 11,000 views |
| `ev-arc-reunion` | ch29s4 | page | arc-cody, arc-romance | Say it again, again |
| `ev-arc-hot-tea` | ch29s5 | page | arc-cody, sp-russ | He pours for his father |
| `ev-arc-kettle` | ch30s1 | page | arc-cody, sp-verna | A kettle from Kroger |
| `ev-verna-hip` | ch30s2 | page | sp-verna | Verna up and cursing her hip |
| `ev-arc-cups-cold` | ch30s3 | page | arc-cody, arc-romance | Two cups going cold |
| `ev-verna-leaves` | ch30s3 | page | sp-verna | Verna reads the leaves and doesn't say |
| `ev-petey-snow` | ch18s2 | page | sp-petey | Petey at the snow reading |
| `ev-petey-bus` | ch19s2 | page | sp-petey | Petey on the team bus |
| `ev-verna-invites` | ch15s3 | offstage (learned ch16s2) | sp-verna | Verna invites both Wellers to Thanksgiving |
| `ev-slip-window` | ch23s3 | page | th-slipping | Dusties behind the slip-house window |
| `ev-slip-why` | ch24s1 | page | th-slipping | Why the names slip |
| `ev-slip-bus` | ch26s1 | page | th-slipping | A teammate forgets his name |
| `ev-slip-taps` | ch26s2 | page | th-slipping | Soft water through every tap |
| `ev-slip-line` | ch26s3 | page | th-slipping | Names kept turn the dusties back |
| `ev-slip-pulled-back` | ch27s3 | page | th-slipping | He pulls the soft water back |
| `ev-russ-follows` | ch26s4 | page | sp-russ | Russ follows with the tin |
| `ev-russ-keeps` | ch28s1 | page | sp-russ | Russ keeps him |
