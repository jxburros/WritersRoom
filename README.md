# Writers Room

A shared workspace where authors and AI agents plan, draft and revise long fiction. The plan, the manuscript and the connections between them are kept together, so that anyone can pick a story decision, find the words that carry it, and see what would break if those words changed.

This is the engine and review app described in [Storyloom-Spec.md](Storyloom-Spec.md) (Storyloom was the working name), with the changes listed under [Differences from the specification](#differences-from-the-specification). It runs on your own computer: a TypeScript/Node.js engine, a review app in the browser, a JSON API, and a program that gives the same operations to agents over the Model Context Protocol. [Togetherness](https://github.com/jxburros/Togetherness) can give it to the agents of a run as one of [your tools](#use-it-from-togetherness).

Nothing in it calls a model. Finding names, following passages through revisions, checking scenes against their contracts and working out what a change would break are all done from the text and from what people and agents have recorded.

## What it does

Open a scene with its contract on the left, clean prose in the centre and evidence on the right. The example from the specification, Scene 14:

> “Noah would have told me.”
>
> Cal slid the envelope across the kitchen table. I slipped it into my coat, careful of the blue wax.

| The contract asks | What is found | Result |
|---|---|---|
| Name Cal | The word in paragraph 2 | Pass, by scanning the text |
| Put Cal in the room | A reviewed passage in which Cal acts, in the part of the scene that happens now | Pass, by annotation |
| Keep Noah offsite | His name in somebody's speech, and nothing that says where he is | Unknown, until a reviewer signs the cast as complete |
| Jamie receives the letter | A reviewed handover from Cal to Jamie | Pass, by recorded state |
| Plant the seal clue | "blue wax" connected to the clue as a setup | Pass, by annotation |
| Conceal the maker | No revelation is recorded, and nobody has read the scene for it | Unknown |

Replace the second paragraph with "Cal called from the station. The envelope was gone." The name check still passes. The presence, the handover and the clue lose their evidence and become unknown. A later scene in which Jamie opens the letter is flagged, because nobody is known to hold it any more. Scenes that did not depend on any of this stay as they were.

`npm test` runs exactly this, and the rest of the [specification's acceptance suite](#tests).

## How a team works here

Writers Room is made for a team of agents, **six or more, besides the readers**, and for the best story they can write together. It is not made for one agent or two, nor for a passable story at the least cost: nobody signs for their own work, a changed paragraph has the whole scene read again, and a changed plan has nearly everything read again. Quality and consistency come first. Caps on spending are there if you set them, and nothing is skipped to save.

**One list, small pieces.** An agent calls `next_task`, does what it gives, and calls it again. The list holds everything there is to do: scenes to write, drafts and scenes to check, things to mend, changes to approve, chapters to read. Each piece comes with why it came up, how to go about it and the calls to make, and is reserved for whoever has it.

- **Scenes, not chapters.** An agent writes one scene at a time. While there are scenes to write, about half the team writes at once, in different places of the book, and scenes side by side go to different writers.
- **Everybody checks everybody.** Writing and checking take turns. A check goes first to whoever had least to do with the scene, and never to whoever made what is being checked.
- **A draft belongs to everybody** the moment it is in.

**Checking is a chance to make it better.** With `mend`, whoever reads a scene changes a few words or paragraphs of it, without sending all of it again; its connections and its log are carried along. Agents are told to change what could be better, whoever wrote it, and not to sign for what they would rather change. Somebody else then checks. Whoever mended something does not sign for it, nor does whoever wrote most of a text that another mended last. A paragraph that goes back and forth stops and waits for you.

**Two fact sheets.** What the plan establishes, and what the prose establishes. Each is checked against itself, and the prose against the plan. Prose may add facts, as long as none clashes.

| When this changes | This is read again |
|---|---|
| One paragraph of a scene | All the facts of the scene, its voices and lines, where it joins its neighbours, and what the chapter repeats |
| A fact of the prose | Everything on record about each person, place and thing it concerns, against itself and against the plan; the chapter; later chapters that take it over; the facts of the whole story |
| The plan | The whole plan, every written scene, and every person, place and thing in them |

Whatever a check changes brings up its own checks, until one finds nothing to change. Each says what brought it up. If prose and plan clash, the prose is mended. Once scenes rest on a part of the plan, an agent changes it only with a reason and somebody else's approval, with everything that belongs together in one change. What has to do with a change of the plan is read first and holds up publishing; the rest is read before a chapter is done.

**Nothing is locked.** A scene is *published* when no check is open on it, and that is all the word means. Anybody may change it, and its checks come back. Until they are done it is *checking*.

**Done** means that every scene that was asked for is written (`requested` on the project names books, chapters or scenes; otherwise all that are planned), that no check is left, and that somebody has then read everything written so far, blind, from beginning to end, for consistency and for craft. What that reading finds is mended, the checks it brings back are made, and everything is read again, until a reading after which nothing had to change.

## Run it

This needs [Node.js](https://nodejs.org) 22.13 or newer.

```bash
npm install
```

```bash
npm run build
```

Put the example in a folder and open it:

```bash
node dist/cli.js demo --folder ~/blue-seal
```

```bash
node dist/cli.js serve --folder ~/blue-seal
```

Your browser opens on the review app. It listens on this computer only, and the address it opens with carries a key; the same address is printed in the terminal. The page keeps the key and takes it out of the address bar. Without it nothing is answered, so another program on the computer cannot act as you. A project lives in a folder called `writers-room` inside the folder you name; see [Where things live](#where-things-live).

To start from a manuscript you already have:

```bash
node dist/cli.js import my-book.md --folder ~/my-book
```

In Markdown, a first- or second-level heading starts a chapter, and a third-level heading or a line of `***` or `---` starts a scene.

## Use it from Togetherness

Writers Room is a program that speaks MCP over its own input and output, which is what Togetherness asks of a tool.

1. Build it once, as above.
2. In Togetherness, open **Settings**, **Your tools**, and add a program:
   - **Name:** `Writers Room`
   - **Program:** `node` (or the full path of `node.exe`)
   - **Arguments**, one per line:
     ```
     /full/path/to/WritersRoom/dist/cli.js
     mcp
     --folder
     {folder}
     ```
   - **Kinds of file it may leave in the working folder:** leave empty. Everything it writes is text.
   - Confirm that you trust the program. Togetherness starts it once to see what it offers.
3. On **New run**, take a team of six or more, and two readers (below). Under **What agents get**, give it to everyone.

Agents then have seven tools, `writers_room_project`, `writers_room_read`, `writers_room_draft`, `writers_room_review`, `writers_room_check`, `writers_room_change` and `writers_room_guide`, and are told in a few lines what Writers Room is. See [The tools an agent gets](#the-tools-an-agent-gets).

**How it fits the way Togetherness works.** Togetherness gives every agent its own instance of a tool, on its own copy of the working folder, and saves the files a call changed back into the working folder. If two agents change the same file, one change is dropped. A database file would lose work at once. So a project is kept as a journal of small text files, and each instance only ever adds to files of its own. Two instances never touch the same file, and copies are brought together by copying files. Every instance reads all the files in one fixed order and arrives at the same project. See [How it keeps one story from many copies](#how-it-keeps-one-story-from-many-copies).

What follows from that, for a run:

- **Nothing is lost.** What an agent drafts is saved as a revision the moment it is submitted, whoever publishes first.
- **Two agents can make changes at the same moment that cannot both stand,** such as reserving the same scene. Both are told it worked. When their copies meet, one change stands on every copy and the other agent is told in the `notices` of its next answer, with what the change was. Reserving a scene first (`claim_work`) keeps this to the cheap moment before the writing.
- **You can watch and review while the run goes.** Run `node dist/cli.js serve --folder <the run's working folder>` and the review app shows what agents have saved, a few seconds behind. What you accept, sign or publish there reaches each agent before its next call.
- **The journal shows up among the run's files.** Agents see `writers-room/journal/…` change like any other file. There is one series of files per agent per run, in pieces of at most 64 KB, so Togetherness's limits on file size and on files listed are not reached by a normal book.

**Who may do what** is set by how you add the program, never by what an agent says:

| Add to the arguments | The agent |
|---|---|
| nothing | is a writer, planner and reviewer. It may not accept its own evidence or approve its own change. |
| `--role writer` | drafts and proposes. Somebody else reviews. |
| `--role reviewer` | accepts evidence, signs reviews, approves changes. |
| `--role coordinator` | also resolves conflicts and changes what is protected, if you delegated that. |
| `--role reader` `--through s14` | gets the published prose up to that scene and nothing else. For a blind reader's report. |
| `--clearance limited` | sees the plan without anything marked restricted or secret. |
| `--actor Ada` | is recorded under that name. Without it, an agent names itself once with `sign_in`, before it does anything else. |

"Someone else has to review this" is decided by name. With one entry for everybody, agents give their own names, which holds as long as they mean to cooperate: an agent cannot change its name once it has done anything, but nothing stops one from giving a false name at the start. Where that matters, add the program once per agent with `--actor`.

Add the program twice under different names, for example `Writers Room` for the writers and `Reading Room` with `--role reader` for one agent, and give each to whom it is for.

**Keeping a secret from an agent.** In a run every agent can also read the files in the folder with its own file tools, and the journal is text. If one agent must not see what another may (a reader, or a character played blind), add `--seal` and a key of your choice to the arguments of every copy of the program. The journal is then encrypted and signed with that key. An agent that opens the files sees nothing, and a file that was not written with the key is ignored. Give the same key to `serve` to open the project yourself.

**What this does not cover.** Writers Room has been run through Togetherness's own tool code with scripted agents on Linux: two agents writing, reviewing and publishing a scene, and a reader on a sealed project. It has not been tried with real models, or by hand on Windows.

## The review app

| View | The question it answers |
|---|---|
| Scene workspace | Which exact lines satisfy this scene's requirements? |
| Plan | Where was this character named, present, speaking, remembered, or expected and missing? |
| Plot and timeline | Which events depend on this decision, and when does the reader find out? |
| Points | Does every part of the story give the reader enough, and where does it go flat? |
| Dialogue | What does everybody say, and what does one character say from beginning to end? |
| Revision comparison | Which connections survived, which changed meaning, and who has to look at their work again? |
| Review inbox | What blocks publication, what needs somebody's judgement, and what can be waived? |
| Production board | What is there to do, and why? Who is active, waiting, blocked or working from an assumption, and what have they spent? |

There is also an overview (the outline, the brief, import, export and the package to download) and a log of every change.

When writers have put drafts forward for the voice of the book, the overview and the board say so and lead to **The voice of the book**: the drafts side by side, each with what its writer meant it to do. The author chooses one and says why, and can change it later. Nothing is published before that.

Highlights can be turned off, and a reading mode shows the prose alone. Every status is shown as a word, not only as a colour. Findings and passages can be stepped through with the keyboard; `?` lists the keys. Every view and selection has an address that can be opened again. The app looks at the project every few seconds, so what agents save appears without reloading.

Publishing from the scene workspace goes through the same gates as an agent's commit. When it is refused, the findings that block are listed with what each would take, and what else would need another look if it went through.

## The pieces

**Records.** Everything in the plan has an id that never changes. Names, chapter numbers and file names may.

| Record | What it holds |
|---|---|
| Project, book, chapter | The brief, audience, genre, point of view, style examples, protected outcomes, review policy and budget; the order of reading |
| Object | A person, place, item, group, rule, theme, clue, secret, promise, arc, thread or motif: its name and aliases, who may see it, whether it has to be on the page |
| Fact | Subject, predicate and value; from when until when; whose perspective (the world, a character, the reader); where it comes from |
| Event | Who takes part and how, where and when, what must come before it, and what it changes: a handover, a move, something learned |
| Relationship | One direction between two people, in words, with the reason and the scene. Earlier states are kept |
| Scene | Its place in the book, point of view, location, time, and frames: parts of it that are a memory, a dream, a letter |
| Contract | What a scene must do: entry state, requirements, exit state, what must not happen, where the writer is free, and intentions only a person can judge |
| Revision | The text of a scene as paragraphs with ids. Never changed; a new one is made |
| Link | A passage, what it is connected to, how, who said so, whether it was reviewed and whether it still holds |
| Change | Proposed edits with what they were based on, what they would affect, who approved, and the result |
| Assignment | Who is working on what, what they read, what they take for granted, their drafts and their budget |

**How true, and who may change it.** These are kept apart. A record's *status* is unknown, inferred, proposed, planned, accepted or superseded. Its *authority* is fixed (only the author changes it), protected (the author or a delegate), preferred, flexible or open. Something planned is never reported as the case: a planned death does not make anyone dead in `get_state`.

**Links.** A link says what a passage means for a record.

| Relation | Meaning |
|---|---|
| named, referred_to | The passage is its name, or a pronoun or description that means it |
| present, enters, exits, acts, speaks, addressed | It takes part, in a frame and by a channel. Speaking on the phone is taking part from afar |
| located_at, holds, transfers, uses | Where things and people are, and who has what |
| depicts, reports, denies, imagines | How the prose shows an event or fact. Reporting a claim does not make it true |
| learns, suspects, believes, conceals, reveals_to_reader | What somebody, or the reader, comes to know |
| sets_up, advances, complicates, pays_off, echoes | What the passage does for a promise, thread, clue, motif or arc |
| supports, contradicts | Evidence for or against a fact or a decision |
| lands_beat | The passage is where a beat of the story's path happens |
| uses_technique | The passage does what a trope or technique does. It brings [points](#points-for-interest) |

Names are found by a scanner that reads only manuscript text. It compares whole words, so "Cal" is not found in "Calvin"; it handles possessives, punctuation and accents; and when two people share a name, or a name is also an ordinary word, it reports the hit and leaves open who is meant until somebody says. Other links are recorded by a writer along with the draft (by quote; the offsets are worked out), by a person selecting a passage, or by an agent that proposes them afterwards. A link from a writer is a proposal. It counts as evidence once a reviewer accepts it.

Links are stored apart from the prose, as offsets counted in Unicode code points, with the quote and the words around it. When a scene is revised:

- A paragraph that was not changed keeps its id; so does one that was only edited. A paragraph that is split keeps its id on the first part, and the others say where they came from.
- A passage is followed only where the text shows it is the same one: untouched, or moved by edits around it. If its place is gone and its words stand in exactly one place, it is moved there. If they stand in several, a person decides. It is never attached to the nearest of several.
- What a passage *means* rests on the sentence around it and on the part of the scene it is in. If either changes, the link has to be looked at again, even when the quoted word is still there. "Cal entered" changed to "Cal never entered" keeps the name and ends the approval.
- A link that is stale, rejected, ambiguous or gone satisfies nothing. It stays on record, and what rested on it is flagged.

**Checks.** Every check says what it looked at, what it expected, what it found, and on what basis: the *text* itself, *structured* records that were accepted, or an *editorial* judgement.

| Rule | What it checks |
|---|---|
| TXT-01 | Names and phrases that are required or prohibited, with how often |
| TXT-02 | Length, and lines or phrases repeated by a speaker, with exceptions for repeats that are meant |
| CAST-01 | Who takes part and how, by frame, and who is not to. A silent character can be present; a name is not a presence |
| DLG-01 | Turns of dialogue by reviewed speaker, or by the cue of a script |
| TIME-01 | One person in two places at overlapping times, or without the time to get from one to the other |
| ITEM-01 | Who holds what: the giver before a handover, the receiver after, two holders at once, somebody using what they do not have |
| CONT-01 | Contradictions inside a scene and between scenes: what a scene takes for granted, against how things stand by then; and words that cannot be said of somebody |
| CONT-04 | Facts of the prose that go against the plan, and what the plan has happen that the prose does not show |
| CONT-02 | A continuity log for every scene an agent writes, a second reader who signed it, and whether what they signed for still stands |
| ITEM-02 | Something that is kept track of, used where it is not, by whom it is not with, or as its power does not allow |
| CONT-03 | A scene that filed no facts under somebody or something in it |
| CONT-05 | What the text says and the log does not: people, strangers, looks, numbers, wounds, the dead at work |
| CRAFT-01 | Slips in one place: words twice, worn phrases, a sentence that stands in the book twice, and what switched-on packs add |
| CRAFT-02 | Habits across the book: scenes that end or open alike, stock gestures, one mould for every comparison, and what switched-on packs add |
| CRAFT-03 | Whether somebody has read the whole book, and what they found that still stands |
| FLAG-01 | Scenes that touch something nobody has read again since it changed |
| SEEN-01 | Scenes that rest on parts of the plan only their maker has seen |
| POV-01 to 04 | Scenes without a teller or a focus; a telling that leaves its place; characters with too little or too much of the book; an unreliable narrator's claims against what happened |
| VOICE-01 | Words a character would never say, somebody else's phrases in their mouth, and frequent speakers without a voice on record |
| VOICE-02 | Narration that drifts from how its teller usually sounds |
| VOICE-03 | Scenes nobody but the writer has read for voice, and characters a blind listener could not tell apart |
| PLAN-01 | Tropes planned for a scene, a chapter or the book, and beats given to a scene, that no accepted passage lands |
| KNOW-01 | Knowledge acted on before it was gained. Guesses, lies and beliefs are told apart |
| READ-01 | A revelation before the point it is kept for, or a payoff before its setup, in the order of reading |
| PLOT-01 | Missing prerequisites, events out of order, promises overdue or marked fulfilled with nothing that fulfils them |
| LINK-01 | Links that point at nothing, no longer hold, or were never resolved |
| PLOT-02 | Subplots that stand still, and what the reader learns too soon or too late of things that happen out of sight |
| WORLD-01 | How a world that is not ours works, what it costs, and whether it is on the page |
| RHYTHM-01 | Chapters that all have the same number of scenes. For information |
| PACE-01 | Points for interest against what is wanted at this stage of the story, if the project asks for any |
| SHAPE-01 | The beats of a path that is to be followed, and what readers of the genre expect |
| VISION-01 | Techniques the author rules out, and those that have to be there |
| NAME-01 | Names that AI models fall back on, in records and in the prose, unless a person asked for them |
| BAN-01 | Phrases that AI models fall back on, in narration and speech, unless a person asked for them |
| SCRIPT-01 | A script without a scene heading, or a cue that names nobody in the plan. For information |
| EDIT-01 | Intentions such as "make the silence hurt", which wait for a person |
| NOTE-01 | A reviewer's notes, open until their words are gone and somebody else agrees, or somebody else agrees to decline them. Grade must blocks publishing the scene; should blocks the chapter being done; author waits for the author |
| READ-02 | The reader panel: readers through each chapter, revelations readers were sure of too soon or never suspected |
| TROPE-01 | A planned trope without a stance (lean, subvert with how, ignore with why), once its scene has a draft |
| VOICE-04 | Publishing before the book has a chosen voice |
| DONE-01 | Whether a chapter, and everything that was asked for, is done, and what stands in the way. Never blocks publishing |

| Outcome | Meaning |
|---|---|
| Pass | Current evidence meets it |
| Fail | A complete scan, or accepted evidence, shows a violation |
| Unknown | The evidence is missing, conflicting, stale or ambiguous |
| Not applicable | Its condition is false |

Missing a required name fails, because every word was read. Missing a presence stays unknown until a reviewer signs that the cast of that frame is complete, for the exact text it has; any edit voids the signature. That nothing is recorded never proves a secret was kept.

Findings that block, and unknowns that block, stop a draft from being approved. A warning needs a recorded decision. A waiver names who gave it, why, and exactly what it was given for. It never turns a finding into a pass, and it lapses when what it rests on changes.

## Points for interest

Tropes and techniques are worth points in fourteen categories: tension, mystery, emotion, surprise, momentum, humor, romance, wonder, dread, warmth, insight, character, setting and world. A cliffhanger brings tension 3, momentum 3 and mystery 1; a betrayal brings emotion 3, surprise 3 and tension 1. There are 310 to begin with, in fifteen groups. The project says how many points a scene should reach at each stage of the story, as a least and a most, in each category and in all.

It is off until you turn it on, in the **Points** view (**Choose a shape**) or on the project record:

```json
{ "type": "project", "scoring": { "preset": "three_act" } }
```

**Your vision** comes first, and only the author can change it; an agent cannot, whatever its role. It says in words what the story is and must not turn into, its tone, which techniques you like, which are never used and which have to be there, what there should be more or less of, and which expectations of the genre you break on purpose. Everybody who works on a scene is told it before anything else. What you rule out is never suggested, and a scene that uses it is blocked. A scene can have an `intent` of its own in your words, and be left alone altogether (`free`). None of this changes when you try another shape.

**Shapes and paths.** There are 17 shapes, from three acts to kishōtenketsu, and 104 paths inside them. A shape says how much of what is wanted when. A path also names its beats, each with what happens and about where.

| Kind | Such as |
|---|---|
| Structures | Fifteen beats, seven points, story circle, hero's and heroine's journey, five acts, Jo-ha-kyū |
| Common plots | The quest, overcoming the monster, rags to riches, voyage and return, rebirth, revenge, the six turns of fortune |
| Out of order | Frame story, then and now, backwards, many witnesses, time loop, mosaic |
| Genre storylines | Whodunit, cozy, heist, conspiracy, haunted house, enemies to lovers, second chance, first contact, coming of age, farce |
| Newer forms | Romantasy, progression, a second life, death game, healing fiction, hopepunk, multiverse, web serial, vertical drama |
| Episodes and short forms | Sitcom, hour of drama, pilot, limited series, audio drama, flash, ten-minute play |

Use a path as it is, or as a template: move, rename, add and remove beats, change any number, and go back to it as it was with one click. As a *guide*, writers are told which beat falls on their scene. Set to *follow*, the manuscript is also checked: every beat has to be landed by a reviewed passage (`lands_beat`), and in order. A beat falls to the scene nearest its place, or to the one you give it to. Each book of a series can have a shape of its own.

**Genres.** Choose any of 25, one or several. Each brings what its readers expect, such as the crime, clues in plain sight and a known fact that turns over, each by about some point in the book.

Besides that you can change what a technique is worth, add techniques and categories of your own, set how many scenes may pass without humor, and say whether a scene outside the range is only noted, is a warning or blocks approval. One scene can have a target of its own (`points` on the scene).

- **Planning.** Give scenes that are not written yet the techniques planned for them (`techniques`). The view and `get_points` count them, so a plot can be balanced before anybody drafts it.
- **Writing.** `get_context` tells an agent how far through the story the scene is, what it should reach, which beat it is, what was used just before, and what would bring what is needed. Suggestions start from what you favor and from what this story has used least, so that two scenes with the same gap are not sent to the same trick. `submit_draft` answers with where the draft stands.
- **Counting.** A passage earns points when it is connected with `uses_technique` and a reviewer has accepted that, never on its writer's word. If the text around it changes, it has to be looked at again.
- **No easy points.** The same technique again within three scenes brings half as much each time, and the same words count once. Only the author or a coordinator sets shapes, targets and values, so an agent cannot lower the bar it has to clear.

A scene's place is counted among the scenes of its book. If the outline does not reach the end yet, say how many scenes the book will have (`scenes`), or the last planned scene is taken for the ending.

The values are a starting guess about craft and were not measured on readers. Points show where a story may be flat. They do not show that it is good. Paths known under somebody's name are described here in our own words and from general knowledge, so check the source if you need one to the letter.

## The ban list

The ban list is not a matter of style, and it is not negotiable: only a person can lift it. It has two parts, names and phrases.

### Banned names

Left to itself, a language model calls everybody the same few things. Nearly 2,600 names of people, places, things and concepts are banned in every project, old ones included. They come from four models, each asked for the first two hundred that came to mind of every kind, and from papers, counts and articles about the names AI overuses. The lists and their sources are in `src/core/craft/names.ts`.

- An agent cannot give a person, place, item or group a name from the list. Any banned part of a person's name counts.
- NAME-01 blocks a scene whose prose uses one. Only names with their capitals count, so a veil is not the Veil. Where a name is also an ordinary word or something real (Stone, Phoenix, Main Street), it is a warning for a person to look at.
- **You decide.** Add a name under **Your vision**, one a line, and it is free. What you name yourself in the plan, or write into a scene, is free as well. Correcting an agent's draft does not free the names already in it.
- **Only you.** An agent cannot add a name to the vision, even an agent given the author role; it is refused, and an entry an agent slipped in some other way counts for nothing. Nor can an agent waive NAME-01.
- Studies found that a model whose favorite names are forbidden settles on the next few. So writers are not shown the list, which would put it in their heads. They are told where a good name comes from, and to try it with `check_names`.

### Banned phrases

The same holds for the phrases a model reaches for when it stops choosing: "a testament to", "the air was thick with", a breath somebody didn't know they were holding, a shiver down a spine, "couldn't help but", a tapestry of anything. The list is in `src/core/craft/phrases.ts`, each pattern narrow enough to find the stock phrase and not the ordinary words in it.

- BAN-01 blocks a scene that uses one, in the narration or in somebody's speech.
- **You decide.** Put a phrase under `phrases` in your vision, and it is free everywhere. For a character who talks in clichés on purpose, add an exception of kind `phrase` for that scene (and paragraph, and words). Only a person can do either; agents are refused, and cannot waive BAN-01.
- `check_names` with `text` lists the banned phrases in a passage, so a writer can look before sending a draft. With `kind: "phrases"` it gives the list.

## How much is asked

A shape is a sketch of the least, and a project is held to one and a half times that (`demand`, 1.5 unless you change it). On top of the shape, every scene owes something of its people, its place and, where the world is not the reader's own, how that world works (`ground`). A scene is as long as it needs to be and owes by its length: about half at 750 words, half as much again at 3,500 (`words` on a scene says how long it will be before it is written). A curve you write yourself is taken as you wrote it.

## A world that is not ours

Say what kind of world the story has: `world: {kind}` on the project, one of modern, historical, future, altered (ours, with something added) or invented. Without it the genres decide. For every kind but modern, WORLD-01 asks for objects of the kind **system**: how power, money, belief, daily life, history and magic (or technology) work, each with what it costs and what it cannot do, and each on the page by the time four scenes are written. A world that has none of one says so in `world.without`.

## Subplots, and what nobody reads

A subplot is an object of kind **subplot**, and its steps are events. An event says where it stands to the page:

| `where` | It happens |
|---|---|
| `page` | in a scene |
| `offstage` | while the story runs, and no scene shows it (`during` says alongside which) |
| `backstory` | before the story began (`when` in words, `time.start` as a number to put it in order) |

`threads` names the subplots a step moves, `knownBy` who knows of it, and `learned` the scene in which the reader finds out, or `later`, or `never`. **Plot and timeline** shows everything in the order it happens, and each subplot against the scenes. PLOT-02 reports a subplot that has stood still, seen and unseen, for more than two written scenes (`plot.maxGap`), and a thing the reader was told too soon or should know by now. Writers get what goes on around their scene in `get_context`.

**Length.** Scenes are as long or as short as they need to be, and a chapter has as many scenes as it needs; nothing asks for a number of either. RHYTHM-01 only mentions it when all chapters have the same count. The book as a whole has a goal in words. Until the author sets one (`length` on the project or a book, or **The brief**), it is advised from the genre: 100,000 to 130,000 for a romantasy, 60,000 to 80,000 for a cozy mystery. These are rough, from general knowledge of the trade.

## The story agrees with itself

A checker that knows only words cannot see that a hand unscrewed on one page picks something up on the next. So whoever writes a scene also sends a **continuity log**: what the scene *sets*, *changes* and *relies on*, each with its quote.

```json
{ "does": "changes", "subject": "odile", "about": "blotter", "value": "in her safe", "quote": "Odile has put the blotter in the safe", "carry": true }
```

**Two ledgers are compared: the plan, and the facts of the prose.** A fact of the plan binds every scene, or those it names with `from` and `until`. What the plan has happen in a scene has to be shown there, and leave behind what it says (`leaves` on the event). Where the plan is silent the prose is free to add, and is held to what it added. If a scene is right and the plan is not, a planner changes the plan; the prose never quietly wins. **Plot and timeline** shows both side by side.

The logs are read in the order things happen, together with the plan's facts and what offstage events leave behind. These block publication:

- a scene relies on something that is not so, or that nobody has set, also within one scene;
- something is set otherwise than it stands, and the change is not shown;
- something marked `carry` is passed over by the next scene with that subject in it;
- words that a fact rules out (`rulesOut`) are said near that person;
- somebody present, the scene's place, a part of the world it shows or a subplot it moves has nothing filed under it (CONT-03);
- an agent's scene has no log, or nobody but its writer has read it against the log (`sign_review`, kind `continuity_review`).

**Things that matter** are kept track of. Mark an item `tracked`, and say its `power`: what it does, what that costs, what it cannot do, how often (`uses`) and what has to be so for it to work (`needs`). Every scene that names it says where it is afterwards and who has it. ITEM-02 blocks a use by somebody who does not have it, in a place where it is not, without what it needs, or once too often. **Plot and timeline** shows each with where it has been, scene by scene, and its history from before the story on.

Drafts written side by side are checked together: `validate` and `get_points` take a proposed `change`. Writers get how things stand in `get_context`; `get_continuity` gives it for one scene, or everything on record about one person, place, system or subplot, with quotes; the app shows the same on each record. The project's `continuity` is `agents` (the default), `everyone` or `off`. The checks know what is on record; a slip that nobody logged is still for the second reader to see.

### What nobody wrote down

A log can only be held against other logs. So the text is read as well, for what its log leaves out (CONT-05): somebody who does something and is not in it, a name nobody has, eyes of another colour, flesh on a brass hand, a dead man at the gate, numbers, wounds, dry streets in the rain. The writer logs what a later scene could get wrong and sets the rest aside (`asides`), where the second reader sees it. This finds words, not meanings: in a trial with sixteen mistakes planted in a finished novel it found thirteen, where the logs alone had found one. The other three, a man of the wrong height and age, a broken rule of magic and a key nobody had logged, are for a reader. `get_continuity` gives whoever signs a scene the questions to ask.

A fact is filed under one name, so that "eyes" and "eye colour" meet. A colour of eyes that changes has to say how.

**A mended draft keeps its log.** A new revision sent without a log keeps the one before it: entries whose quotes still stand go on, and those whose words are gone come back as `needs_quote` and count as missing until they are sent again, alone if need be (`log_continuity` with `merge`). The second reader's signature is not carried: the new text is signed again, and nobody who had a hand in the log signs it.

**When an earlier scene changes**, a published one can stop being true. Such a change is not published unless the later scene is mended with it. Scenes that take up something that has changed are listed for reading again in the **Review inbox**.

## The prose itself

- **Slips** (CRAFT-01): a word twice, phrases worn through, the same sentence in two places.
- **Habits** (CRAFT-02): what is fine once and tires a reader by the tenth time. How scenes end and open, stock gestures, comparisons built in one mould, words such as *very* and *rather*. They are counted over the whole book, with every place.
- **Packs of checks, switched for the kind of writing.** Every craft check has an id (`craft.word_twice`, `craft.stock.nod`, `dialogue.bookisms`, `tight.filter_words`, ...) and belongs to packs. `core` and `habits` are on for prose; `screenplay` is on where there is a script, and a script project has the prose packs off. The others are switched on by the project: `dialogue` (said-bookisms, adverbs on tags, *said* avoided, a tag on every line, long runs of bare speech), `tight-prose` (filter words, *began to*, *suddenly*, adverb and passive density, nominalizations), `rhythm` (sentences or paragraphs of one length, one-sentence paragraphs), `young-readers` (long sentences, long words), `poetry-lyric` (switches off prose habits a poem uses on purpose; end words if asked), `comedy` (laughter on the page, narration that exclaims, jokes explained) and `literary` (abstract nouns, lists of three). Each counts and quotes; none says a sentence is wrong.

  ```json
  { "type": "project", "craft": { "packs": { "dialogue": true, "habits": false },
    "checks": { "craft.hedges": true, "dialogue.bookisms": { "severity": "block", "threshold": 0.1 }, "craft.stock.nod": false } } }
  ```

  Defaults come first, then packs, then single checks: a check named on the project beats its pack. `severity` replaces the usual (a warning on an agent's text, info on a person's), so an author can make a habit block a draft. `threshold`, `min` and a check's other numbers change when it is reported; `null` removes a setting. Unknown ids are refused with the ones near them. Only the author or a coordinator changes it. `get_project` (`craft`) and the `guide` tool's `craft` topic list the catalogue and what is on; `get_context` names the packs. Worn phrases and banned names are not craft settings.
- **The whole book, read by one pair of eyes** (CRAFT-03). `read_book` asks somebody who did not write it ten questions that no check can answer: which scenes turn alike, which threads are lost, who should have known. Each problem they quote stays open until its words are gone or somebody decides on it.

## A second pair of eyes

No agent signs for its own work, brings text in as published, or changes the policy it works under. That has always held for texts, connections and changes. Once more than one agent works on a project it holds for the plan as well:

- **What an agent puts in the plan** is read by somebody else before a scene that rests on it is published (SEEN-01). Your own records need no second look, and neither does anything that came in with an approved change.
- **What an agent takes out of the plan** is missed until somebody agrees, and they see what it was.
- **What switches a check off** does nothing until somebody else agrees: a planned trope that is dropped, an exception, a scene that is meant to sound different, a waiver by whoever wrote the text.

`second_look` lists what waits, and takes agreement to exactly what was read; a later change waits again. The **Review inbox** shows the same list, so you can be the second pair of eyes too. `policy.secondLook` on the project can be `when_shared` (the default), `always` or `off`, and only a person can change it.

## Reviews that run out

A review is good only until something under it changes. Then it is due again, by itself, and whatever has to be read is cut into small blocks on one board (`review_board`, and **To read again** in the Review inbox).

| Block | The question |
|---|---|
| `filed:` a scene | Are the scene's facts on record as the scene has them, under the right people, places and things? |
| `scene:` a scene | Does the scene do what was planned for it? |
| `facts:` a person, place or thing | Do all the facts about this one agree with each other? |
| `ledger:` a chapter | Do the chapter's facts agree across everybody in it, and with what came before? |
| `plan:` a person, place or thing | Do the facts on record match the plan for this one? |
| `dialogue:` a person, in a chapter | Do their lines sound like them, and like nobody else? |
| `seam:` two scenes | Do they join, though different hands wrote them? |
| `repeats:` a chapter | What comes back, here or from elsewhere in the book, and should not? |
| `story` | Do the facts of the whole story agree with each other? From the second chapter on |
| `whole_plan` | Does the whole plan still work? Any change to the plan asks for it |

- **Flags add up.** Every change flags each block it touches. Ten changes to one person are one block with ten flags, and one reading clears them all. Putting a thing back as it was takes its flag away.
- **Anybody may take a block**, up to five at a time, except an agent who had a hand in what changed, as long as an agent is at work who had none. Your own change does not let an agent judge its own work.
- **A change to the plan goes everywhere.** Every `scene:` and `plan:` block is measured against the plan as a whole as well. A block that has nothing directly to do with what changed is marked `far`.
- **What is read is what is signed.** If the block changes in between, it has to be read again. A reviewer signs that it holds, or says what is wrong; a problem stays until somebody reads the block again and signs.
- **Publishing waits** (FLAG-01): an agent's scene is not published while a block it touches is open, and a new chapter does not begin while the whole plan is. A draft is reviewed before it is out by naming its `change`, and that review counts once the change is made. `seam:`, `repeats:`, `story` and far blocks hold nothing up; they are checks on a scene that is in the book, and it is not published in the full sense, nor its chapter done, before they are read.

`policy.reviews` on the project is `block` (the default), `note` (open blocks are shown and stop nothing) or `off`, and only a person can change it. Where `continuity` is `off` it is `note`. A project on which no agent works has no board. What you write yourself flags the blocks it touches too, and your own scenes are never held up.

The board knows that something changed. Whether it is right is for whoever reads it.

## Everybody sounds like themselves

**The narration** is measured scene by scene, without the dialogue, and set against what is usual for the same teller: sentence length, contractions, comparisons, adverbs, semicolons, dashes, questions. A scene that is far off is pointed out (VOICE-02), which is how a second writer's hand shows. A scene meant to sound otherwise says why (`apart`). The author can name scenes that have it right (`voice.sample` on the project).

**The voice is chosen before the first scene goes out** (VOICE-04). Without one, no agent's scene is published. Writers audition: each drafts the same passage and puts it forward (`file_report`, kind `audition`), and the author chooses one with a reason (`voice {chosen, why}` on the project), or names sample scenes. VOICE-02 then measures against what was chosen. The author can let a coordinator choose (`quality.chooser`) or make the check a warning (`quality.voice`); nobody else can.

**Each character** has a voice on their record: words they would never use, phrases that are theirs alone, whether they use contractions, how long their lines run. VOICE-01 holds their lines to it, and asks for a sheet once somebody has ten lines.

**A listener** does what counting cannot. `get_voice` with `blind` gives lines without names; whoever takes the test says who speaks. Characters who are mistaken for somebody else more often than not are too close. Every scene an agent wrote also needs somebody else's signature that its voices are right (`voice_review`), or it is not published. The **Dialogue** view shows all of it.

## Who tells it

A record of the kind **narrator** says who tells the story and how: first person, second, over one character's shoulder, all-knowing, from outside, or as a document. It holds what that teller knows and what they never know, the same in every scene. A narrator is named on the project, a book or a scene, and each scene has one focus. A book may move from one character to the next; a scene does not.

- **Keeping its place** (POV-02): an "I" in a third-person scene, somebody else's thoughts, or something told that the teller or the focus cannot know.
- **Time for everybody** (POV-03): `perspectives` says what share of the book each character should have and how many scenes they may be away.
- **Unreliable narrators** (POV-04): what they say stands beside what happened. The truth has to agree with the record, and the teller with their own story. The reader's moment of finding out is tracked.

**Plot and timeline** shows all three. Whether somebody is in another head is read from a few verbs ("Cal knew"), so it is put as a question; a subtler slip is for a reader to hear.

## Tropes at their own size

`techniques` can stand on a scene, a chapter or a book. A trope of a chapter lands by the end of its last scene, one of a book by the end of the book, or `by` a scene or a place you give. Uses carry a `stage`: setup, build or payoff, and only a payoff lands it. Writers are told of the larger tropes around their scene. PLAN-01 blocks a scene at which a planned trope is due and has not landed, unless a planner dropped it with a reason. Whether a passage really does it is for a reviewer to judge.

Every planned trope also says what is done with it (`stance`, TROPE-01): `lean` (play it straight, it serves), `subvert` with `how` (`inverted: true` still counts), or `ignore` with `why`. An expectation of the genre the author breaks (`vision.subverts`) counts as subvert. A trope with no stance blocks the scenes it stands over once they have a draft; one ignored on purpose is not due to land, once somebody else agrees. Default treatment is not a choice.

## Quality, held to

The checks above keep a book consistent. These keep it good, and are enforced as firmly. Each is told to agents in the guide (topics `notes`, `readers`, `audition`, `done`).

**Notes that stay open** (NOTE-01). A reviewer files a problem with its quote, what it does to a reader, and a grade: `must` (a slip of fact or continuity, a break of fair play, copied or lifted words, a misquote, a wrong name, broken typography), `should` (a re-introduction, a tic, an echo, a weak beat) or `author` (taste, such as length or tone). The note stays open until its words are gone from the scene and somebody other than whoever wrote the new text agrees it is mended (`file_report` kind `verdict`, `fixed`), or it is declined with a reason that somebody else, or a person who is the author, agrees to. A `must` note blocks publishing the scene; a `should` note keeps the chapter from being done; an `author` note is listed for the author and never stands in an agent's way.

**A reader panel** (READ-02). Readers (`--role reader --through s14`) file what they lost interest in and what confused them, with quotes, and what they suspect for each question the plan gives them (`get_project` lists the questions, never the answers), with how sure they are: hunch, likely or sure. A chapter is not done until two readers who wrote none of it have reported through it. A revelation is flagged when half the readers were sure, and right, three scenes or more before it; an early hunch is fair play. A revelation nobody suspected even as a hunch is flagged as a possible failure of fair play. A scene most readers lost interest in becomes a `should` note by itself. What is right comes from the plan: a secret with `revealAfter` and `plot {question, answer}`, or an event with `learned`, `question` and `answer`.

**Done** (DONE-01). A chapter is done when no check is open on any of its scenes, notes of grade `must` and `should` included, the panel has read it, and the whole book is not due to be read (CRAFT-03). The story is done when that is so of everything that was asked for and somebody has read all of it blind as it stands (see [How a team works here](#how-a-team-works-here)). `get_project` gives `standing` for each scene, `done` or `not_done` for each chapter, and `story` for the whole. None of it stops a scene from going into the book.

**Settings.** The author sets the bar on the project, and only the author changes it:

```json
{ "type": "project", "quality": { "readers": { "min": 2, "sure": 0.5, "early": 3, "lost": 0.5 }, "tropes": "block", "voice": "block", "chooser": ["author"] } }
```

`readers.min: 0` turns the panel off; `tropes` can be `block`, `warning` or `off`; `voice` can be `block` or `warning`, never off. Like continuity, the panel and done apply where agents wrote, or everywhere with `continuity: "everyone"`.

## Dialogue on its own

The **Dialogue** view, `extract_dialogue` and `writers-room dialogue --speaker Cal` give only what is said: all of it, or one character from beginning to end, in one scene or the whole story, to read or to save.

In prose, what stands in double quotation marks is speech. Who says it comes from a reviewed "speaks" connection. Where there is none it is read from the words around it: "said Cal", a speech that runs on, or what Cal does in the same paragraph. Each such line is marked as a guess; confirm or correct it with a click. `--sure` leaves guesses out, and no check ever counts one. A line such as "she said" is left without a speaker. Speech in single quotation marks is not found.

## Scripts

A project, or one scene of it, can be a script (`format: "script"`, or **Written as** in the brief). The text is [Fountain](https://fountain.io), the plain-text form that screenwriting programs read: scene headings, action, a name in capitals with the speech under it. Plan, contracts, connections, review and points work as they do for prose. The cue says who speaks, so nobody has to connect speakers.

`import` takes a `.fountain` file, scene by scene heading, with `# Act One` as an act. `export` gives Fountain back. The app shows a script laid out as one, with its length in pages. For the stage or for audio, start a heading with a full stop: `.The kitchen, night`. Final Draft files and PDF are not read or written; screenwriting programs convert Fountain to both.

## Working together

**Roles.** The author sets what is fixed, delegates what is protected, and sets budgets. A coordinator schedules and settles ordinary conflicts. Planners propose events and contracts. Writers submit prose and evidence. Reviewers check evidence and judge the writing. A reader sees only released prose up to a point. One model can hold several roles; nobody needs an agent per character.

What an actor may see is enforced on every answer: records, excerpts, search results, counts and findings. A finding about something an actor may not see is withheld from it and left for a reviewer who may. Prose and notes are treated as story, never as instructions.

**A scene, from claim to commit.** `next_task` leads an agent through this; each step can also be called by itself.

1. `claim_work` reserves one scene for a time and records what the work starts from. If the draft rests on something not established yet, such as that Jamie will hold the letter, it is given as an assumption: drafting goes ahead, approval waits.
2. `get_context` gives the brief, the contract, how things stand on entry, what is unresolved and what must stay possible later, within a budget of tokens. These always come. People, the end of the scene before, how each has spoken so far, and earlier passages are added by rank while they fit, and what did not fit is listed. If what always comes is more than the budget, it fails and says how much is needed. What was read is recorded on the assignment.
3. `submit_draft` takes prose, links, proposed records, questions and deviations in one request and answers with every check as if the draft were published. The reservation ends here. With `propose`, the draft is put forward at once.
4. Others mend what could be better (`mend`), accept or reject links, sign what only a person can know, and decide on warnings.
5. `propose_change` shows what publishing would do: which checks change, which links stop holding, which other scenes would need review, whose work in progress read something that would change.
6. `commit_change` publishes text, records and the note of who approved together, or not at all. It checks again that the caller may, that the approvals are there, that nothing it was based on has changed, that no finding blocks, and that the assumptions hold. If not, nothing changes, the draft is kept, and the answer says what stands in the way; for a conflict, what changed and how the two texts differ.
7. Afterwards, `list_work` marks assignments whose inputs changed.

What an assignment depends on is recorded as questions as well as records: "who holds the letter on entry to Scene 15?" A handover added to an earlier scene changes that answer without touching anything the assignment had read, and is noticed.

**Branches** hold alternate versions of the story. `branches` compares two, record by record and scene by scene, with the checks that fail in only one, and puts a merge forward as a change that is reviewed like any other.

**Alternatives.** For a question about the plot, answers are collected without anyone seeing anyone else's, shown side by side, and the ones not chosen are kept with a short reason.

**Cost.** The engine's own estimates of tokens are kept apart from what providers report. Caps on the project and on an assignment are checked before more work is handed out, rounds of revision can be limited, and nothing here replays a chat: agents exchange drafts, proposals and short decisions.

## The tools an agent gets

What an agent is given costs it something with every call, so there are few tools, by what the agent is doing, and the detail is paid for only when it is needed.

| Tool | Its actions |
|---|---|
| `project` | get_project, put_records, get_records, get_history, check_names, branches, import_text, export, sign_in |
| `read` | read_scene, search, find_passages, inspect_passage, compare_revisions, get_coverage, get_state, get_reader_exposure, get_timeline, dialogue, extract_dialogue, get_narrator, get_voice, read_book |
| `draft` | next_task, mend, claim_work, get_context, submit_draft, add_links, log_continuity, release_work, list_work, report_usage |
| `review` | review_link, sign_review, second_look, review_board, review_queue, resolve_finding, file_report, discuss, alternatives, get_continuity |
| `check` | validate, get_points, get_shapes |
| `change` | propose_change, approve, commit_change |
| `guide` | the topics, and any action in full |

- Every tool but `guide` takes `action`, one of its operations, and `options`, that operation's input: `draft` with `{"action": "submit_draft", "options": {"scene": "s14", "text": "…"}}`.
- The list says in one line what each action does. `guide` with an action's name gives what it does and every option it takes. A call with a field the action does not take comes back with all of them, so an agent learns an action by using it.
- A reader is offered only what a reader may do.
- The whole list is about 7,300 characters (some 1,800 tokens) with every call, where one tool per operation was some 56,000. `node dist/cli.js tools` says what each tool costs against `tests/mcp-surface-baseline.json`. The test fails when a tool, the whole list or the instructions grow past it, or a tool passes 2,000 characters. `tools --update` locks a smaller surface in; `--update --allow-growth` accepts a larger one on purpose.
- The JSON API keeps one route per operation, as below.

This replaced one tool per operation. An MCP client that called the operations by name (`submit_draft`) calls them through their tool now (`draft`, action `submit_draft`).

## How it keeps one story from many copies

A project is a folder of append-only text files, the journal. Each running engine (an agent's instance, the review app) is a *writer* and adds only to files of its own. One line is one change: who made it, on which branch, what it was based on, and what it does.

Every engine reads all writers' changes in the same order: by a counter that is always ahead of everything the writer had seen, then by writer. So a change never comes before one it was built on, and two changes made at the same moment on different copies get an order that is arbitrary but the same everywhere. A change is applied whole or rejected whole, by rules that depend only on what came before it:

- It names the versions it expects. If one of them has changed, it is rejected. Two people may change different fields of one record at the same time.
- It must have been allowed for whoever made it. This is checked again by every engine that reads it.
- It must not go against somebody else's reservation.
- A key that came with the request makes a repeated request count once.

Nothing is ever overwritten. Every version of every record stays, and a branch points at the versions it shows. A *snapshot* names a point in the journal; any engine that has the files up to it gives the same manuscript, plan, evidence and findings for it.

## The API

`serve` offers every operation as JSON over HTTP, for agents that Togetherness does not start:

- `GET /api/v1/` lists the operations with their input.
- `POST /api/v1/<operation>` with a JSON body. The answer has `ok: true` and the result, or an HTTP error status with `{ ok: false, error: { code, message, detail } }`.
- `Authorization: Bearer <token>` says who is calling. The app's own key is kept with your user's settings and comes in the address the app opens with. Others come from a file you name with `--tokens`: a list of `{ "token", "name", "roles", "clearance", "through" }`. Nothing in the body can change who the caller is.
- `Idempotency-Key` on a request that changes something makes a repeat return the first answer. The same key with different content is refused.
- Lists come in pages (`limit`, `cursor`, `next_cursor`). Most operations take `branch`, and reading ones take `snapshot`.

Error codes: `invalid`, `not_found`, `forbidden`, `missing_authority`, `conflict`, `stale_input`, `invalid_anchor`, `unresolved_gate`, `budget_exhausted`, `leased`, `key_reuse`, `too_large`, `sealed`.

| Operation | It gives |
|---|---|
| `get_context` | Ranked sections for a scene within a token budget, their sources, what was left out, what was read |
| `get_state` | The facts in force for a record at a point in the story, from one perspective, with what they rest on |
| `get_reader_exposure` | What a reader has met up to a position |
| `find_passages` | The passages connected to a record, direct or through an event, with excerpts |
| `inspect_passage` | The links, plan items, state effects and findings on a passage |
| `get_coverage` | Where something is planned, supported, missing, unexpected or stale |
| `next_task` | One piece of work, why it came up, how to go about it and the calls to make; with `list`, all of them and how far the story is from done |
| `mend` | A revision with only the given words changed, its log carried along, put forward in place of what waited |
| `claim_work` | An assignment, a reservation and the assumptions it works from |
| `submit_draft` | A draft revision, unresolved passages and the checks |
| `review_link` | The evidence as it now stands and the checks that changed |
| `validate` | Findings with their evidence, the same every time for the same snapshot |
| `propose_change` | A change, what it would affect and the approvals it needs |
| `commit_change` | A new snapshot, or a conflict that says what differs |

| `get_points` | What each scene brings and should reach in points for interest, the gaps, and what would fill them |
| `get_shapes` | The library of shapes, paths and genres |
| `extract_dialogue` | Only what is said, by everybody or by some characters, with how each speaker is known |
| `check_names` | Which of some names are banned, or the whole list |

There are 46 in all; the rest cover records, history, search, import and export, review queues, branches, earlier lines, reports and budgets.

## Command line

```
writers-room serve [folder]      Open the review app on a folder.
writers-room mcp [folder]        Give the tools to an agent, over this program's input and output.
writers-room tools               List the tools an agent gets, with what they cost against the baseline. --update locks a smaller surface in.
writers-room demo [folder]       Put the example scene in a folder.
writers-room import <file>       Bring a manuscript (Markdown, text) or a script (.fountain) into a folder.
writers-room export              Print the manuscript as clean Markdown, or a script as Fountain.
writers-room dialogue            Print only what is said. --speaker for one character, --sure to leave out guesses.
writers-room validate            Run the checks and print what is open.
writers-room measure             Count what went into the project: checks, corrections, revisions, tokens, time.
writers-room package <file>      Save the whole project, with its history, as one file.
writers-room unpack <file>       Make a project from such a file, in an empty folder.
```

Run them as `node dist/cli.js <command>`. `--folder` names the working folder, `--dir` the project's folder inside it, and `--seal` or `--seal-file` the key of a sealed project.

**Export.** `export` gives clean Markdown or plain text: prose and headings, and nothing the engine added. Plain text alone cannot bring links back. For that, `package` saves the journal itself as one JSON file, and `unpack` restores every id, passage, decision, link and version from it.

**Measuring whether it helps.** Run the same brief, model and budget through a plain outline, through one agent with Writers Room, and through a team with it, with the same continuity traps planted. `measure` then counts for each project what can be counted: open findings by rule, approvals given over a blocking finding, links rejected and changes sent back, revisions per scene, changes lost to a concurrent one, tokens estimated and reported, elapsed time, and the averages of what blind readers scored for voice, coherence, pacing and credibility in their reports. Contradictions that were missed and false alarms have to be judged against the list of what was planted.

## Where things live

```
<working folder>/
  writers-room/
    journal/<writer>-0001.jsonl    one series of files per writer; text, append-only
    export/manuscript.md           written when you ask for it
```

The review app remembers its key and which series of journal files is its own for a folder in `~/.local/state/writers-room` (`%LOCALAPPDATA%\WritersRoom` on Windows), so that a year of daily use does not leave a file per day. Nothing else is kept outside the folder. The folder can be put under version control, copied, or synced as it is.

## Tests

```bash
npm test
```

| File | What it covers |
|---|---|
| `tests/opening.test.ts` | Milestone 1: the opening example and its rewrite, end to end, without a model |
| `tests/acceptance.test.ts` | The 20 cases of the specification's acceptance suite, by number |
| `tests/milestones.test.ts` | Milestones 2 to 5: a ten-chapter story with planted contradictions; three writers on three sealed copies; branches, alternatives, voice and reader reports; a 100,000-word manuscript through reorder, rename, deletion, merge and round trip |
| `tests/engine.test.ts` | The journal, the fixed order, rules of who may change what, reservations, branches, the seal |
| `tests/names.test.ts` | Banned names, and what the author asks for |
| `tests/continuity.test.ts` | Contradictions, carried facts, ruled-out words, logs and signatures; tropes of scenes, chapters and books |
| `tests/holes.test.ts` | What an audit found: ways round the checks, what nobody logged, habits of prose, the whole-book reading |
| `tests/reviews.test.ts` | The review board: what a change flags, who may read it, claims on two copies, and what a draft waits for |
| `tests/teamwork.test.ts` | A team of scripted agents that works from the one list, from nothing to done; mending, changes to the plan that ripple, and the last reading |
| `tests/eyes.test.ts` | The second look: what waits, who may agree, and what does nothing until then |
| `tests/narrator.test.ts` | Tellers, focus, limits, perspective time and unreliable narrators |
| `tests/quality.test.ts` | Notes that stay open, the reader panel, a stance on every trope, the voice audition, done, and the log of a mended draft |
| `tests/voice.test.ts` | The narration's voice, character sheets, the blind test and its signature |
| `tests/story-world.test.ts` | How much is asked, worlds and their systems, subplots and what happens out of sight, chapter rhythm |
| `tests/craft.test.ts` | Points for interest, shapes and genres, the author's vision, dialogue on its own, scripts |
| `tests/interfaces.test.ts` | The MCP program and the HTTP API from outside |
| `tests/review.test.ts` | The faults an independent review of the engine found after the rest passed, each as the scenario in which it showed |
| `tests/togetherness.test.ts` | Runs inside Togetherness, through its own tool code, with scripted agents. Needs a checkout of Togetherness beside this one (or `TOGETHERNESS_DIR`) with `npm ci` done, and `npm run build:server` here. Skipped otherwise |

On the 100,000-word fixture, on the machine this was written on: the first full validation takes about 0.2 seconds, the next ones are answered from what was kept, and reopening the project from its files takes a few milliseconds.

## Differences from the specification

- **Storage is a journal of text files, not SQLite.** The specification proposes one SQLite database and one engine process. Togetherness gives each agent its own instance on its own copy of the folder, where a database file could not be shared. The journal gives the same guarantees in that setting: changes are atomic, history is immutable, and commits conflict where they must. The indexes by passage and by target are built in memory when a project is opened. Full-text search reads the manuscript directly, which takes milliseconds at 100,000 words.
- **A conflict between two copies is found when they meet,** not at the moment of the second commit. Within one engine (the review app, the HTTP API) the second commit is refused at once, as specified. Between copies, both commits are accepted locally, and when the copies meet, one stands and the other's author is told. Nothing is lost either way.
- **Name hits are not stored.** The scanner works them out from the text each time, so there is nothing to keep in step. A hit gets a link id that is the same every time for the same revision, paragraph, offset and target.
- **Who the caller is comes from how the program was started** (`--role`, `--actor`) when it runs as an MCP program, since nothing else is known about the caller there. An agent can give itself a name once; it cannot change what it may do.
- **The seal is an addition.** The specification's rule that a restricted agent learns nothing through any route cannot be kept by an engine alone when that agent can also read the project's files, as in a Togetherness run.
- **Reader speculation** has no model of its own. What a reader suspects is a report a reader files, tied to passages and to the questions the plan asks, and held against the plan's answers (READ-02).
- **Points for interest and scripts are additions.** The specification leaves out mandatory story formulas. The points are optional, and every value in them can be changed.
- **Embeddings** are not used. The specification asks for them only if retrieval tests show a gap; context is put together by rule and rank.
- **Not built,** as deferred in the specification: publishing, cover art, audio, a full word processor, custom training, and simulation of a population.

## What has and has not been tried

- All tests pass on Linux with Node.js 22. Windows runs in CI and has not been tried by hand.
- Agents in the tests are scripted. No real model has used the tools yet, so the wording of the tool descriptions and of the guide has not been tried on one.
- The review app has been used in Chromium only, with the example and small projects. Not tried: a screen reader, very long scenes, plans of thousands of records.
- The review app has no screens yet for comparing and merging branches, for alternatives or for searching the manuscript; those are operations only. A link made in the app covers one passage in one paragraph. An event's participants and effects are edited as JSON. Closing the page with unsaved text asks first; moving to another view inside the app does not.
- Reopening a project reads the whole journal. That is fast at the sizes tested (a 100,000-word book with its plan). A journal is never shortened, so a project that is revised for years keeps growing, and nothing here compacts it yet.
- Each start of the MCP program is a new writer with files of its own. Many short sessions leave many small files.
