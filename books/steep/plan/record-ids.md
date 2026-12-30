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
