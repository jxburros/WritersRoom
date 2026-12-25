# Storyloom

Product and engineering specification · Draft 0.1 · December 24, 2026

**Product goal** — Give authors and AI agents a shared workspace for planning, drafting and revising long fiction. Anyone with access should be able to select a story decision, find the words that carry it, and see what would break if those words changed.

Storyloom is a working name. This specification proposes a standalone, local-first engine with a human review interface and a provider-neutral agent API. Togetherness is the first intended orchestration client. Integration details remain to be verified. All fictional examples below are test fixtures.

## 1. The first working experience

Open a scene with its contract on the left, clean prose in the center and evidence on the right. Selecting a requirement highlights the passages that support it. Selecting prose shows linked characters, events, facts, story threads and downstream dependencies. Each highlight can explain who made the connection, how it was checked and whether it still applies.

**Scene 14 · The letter**  
Jamie narrates. Cal must be physically present and named. Noah may be discussed but must remain offsite. Jamie must acquire the letter. The reader should notice the blue seal without learning who made it.

> “Noah would have told me.”
>
> Cal slid the envelope across the kitchen table. I slipped it into my coat, careful of the blue wax.

| Contract item | Evidence | Result |
|---|---|---|
| Name Cal | Exact word in paragraph 2 | Pass by text scan |
| Put Cal in the room | Reviewed action linked to Cal in the current kitchen scene | Pass by annotation |
| Keep Noah offsite | Quoted name in paragraph 1, no verified location | Unknown until location or cast review |
| Jamie receives the letter | Reviewed transfer from Cal to Jamie, linking “envelope” and “it” to the letter | Pass by recorded state change |
| Plant the seal clue | “blue wax” linked to the clue as a setup | Pass by annotation |
| Conceal the maker | No recorded reveal, reader review incomplete | Unknown |

The engine can find names immediately. The other passes in this example assume a reviewer has accepted the linked interpretations. The words alone cannot establish that the envelope contains this specific letter. Clicking the transfer opens both the evidence and the prior possession record.

**Revision test.** Replace paragraph 2 with “Cal called from the station. The envelope was gone.” The name check still passes. The old presence, transfer and clue links lose validity. Confirming the call as remote fails the physical requirement if remote-only participation is established. A later scene where Jamie opens the letter now needs review. Unrelated scenes stay ready.

## 2. Product rules

1. A plan records intent. Accepted prose records what the audience encounters. Canon records what is true in the fictional world. Keep disagreements visible until someone resolves them.
2. Give every planning object a persistent ID and a manuscript connections view, including objects with zero links. Names, chapter numbers and filenames may change.
3. A link can run from any planning object to many passages, and a passage can support many objects. Store the relation once and index it in both directions.
4. Let agents draft with incomplete information. Enforce required evidence at approval. An author may deliberately keep something ambiguous or unwritten.
5. Preserve past versions. Never silently rewrite another agent’s draft, revise a protected decision or turn a model inference into canon.
6. Core navigation, validation and revision tracking must work without a model call. Label model suggestions and record their origin.

## 3. Story records

Use stable opaque IDs scoped to a project. Every revision carries a branch, parent revision, actor, timestamp and reason. A branch head selects the visible versions. Reading a historical snapshot must reproduce its manuscript, plan and evidence together.

| Record | Required information and behavior |
|---|---|
| Project and book | Creative brief, audience, genre, POV rules, style examples, protected outcomes, review policy, defaults and budget |
| Story object | Type, display name, aliases, description, visibility, lifecycle, version and optional parent. Types include people, places, items, groups, rules, themes, clues, secrets, promises, arcs and threads |
| Fact | Subject, predicate, value or object ID, story interval, perspective, authority, provenance and optional supporting event |
| Event | Participants with roles, location, story time or relative ordering, prerequisites, effects and causal edges |
| Relationship | Directed pair, dimension, qualitative state, reason and effective event. Preserve the prior state |
| Scene | Stable ID, chapter placement, reading order, story intervals, POV, location, frames and contract revision |
| Frame | Segment of a scene with its own time, location and mode, such as present action, memory, dream or embedded letter |
| Contract item | Target, scope, predicate, expected value, acceptable evidence, enforcement, owner and rationale |
| Manuscript | Immutable scene revisions with ordered, stable paragraph IDs and exact source text |
| Passage link | Target object or record, passage range, relation, frame, provenance, review status and validity |
| Change set | Base snapshot, affected IDs and revisions, proposed edits, supporting passages, decisions and resulting snapshot |
| Assignment | Actor, read dependencies, write scope, expected inputs and outputs, status, budget and handoff notes |
| Finding | Rule version, snapshot, scope, expected and observed values, evidence, status, severity and resolution |

Keep **truth status** (unknown, inferred, proposed, planned, accepted, superseded) separate from **change authority** (fixed, protected, preferred, flexible, open). Alternate stories live on branches. A planned death cannot make someone dead in a current-state query.

## 4. Manuscript connections

### 4.1 What a connection means

| Relationship | Intended use |
|---|---|
| named, referred_to | Literal surface form or resolved reference, including an alias, title or pronoun |
| present, enters, exits, acts, speaks, addressed | Participation with a frame, location and channel. Speaking over a phone is remote |
| located_at, holds, transfers, uses | Physical state and item transitions |
| depicts, reports, denies, imagines | How prose represents an event or fact. Reporting a claim does not establish its truth |
| learns, suspects, believes, conceals, reveals_to_reader | Changes in knowledge for a specified audience |
| sets_up, advances, complicates, pays_off, echoes | Narrative function tied to a particular promise, thread, motif or arc |
| supports, contradicts | Evidence for or against a particular assertion or decision |

Link a passage to the most specific record available. A transfer event links to its participants and item. An item search can follow that path, but must distinguish an indirect event connection from a literal name hit. Never count indirect links toward unrelated requirements.

**Coverage policy.** Each object can be required on page, optional, background only, deliberately hidden until a reading position, or retired. A planning-only secret may have several foreshadowing links and zero revelations. The coverage view separates planned appearances, observed links, missing evidence, unexpected appearances and stale evidence. An unplanned appearance opens a proposal, allowing discovery writing.

### 4.2 Creating links

1. Scan only manuscript text, excluding notes, contracts, comments and deleted versions. Match approved names and aliases with a versioned normalization and word-boundary policy. Preserve source offsets through normalization. Default to Unicode NFC and case folding with optional case-sensitive aliases. Handle possessives and punctuation. Reject substring matches such as Cal in Calvin.
2. Preserve ambiguous candidates. If two characters share “Sam” or an alias is a common word, a literal hit survives but identity remains unresolved. Never infer presence from the cast list.
3. Writers may submit links alongside clean prose using paragraph ID, quoted text and surrounding context. The engine computes offsets. A human can select a passage and choose a target and relationship. An optional extraction agent proposes additional links after drafting.
4. Validate the quoted text and target revision. Group duplicate suggestions for review. Record source as scanner, writer, extractor or reviewer. Only policy-authorized reviewers may accept semantic evidence. Keep confidence separate from acceptance.
5. Maintain one index by passage and another by target. Support filters for book, scene, reading position, story time, branch, relation, certainty and validity. Results include a short excerpt and a jump to the exact revision.

### 4.3 Anchors and revision safety

Store annotations separately from prose. Use half-open Unicode code-point offsets in the original paragraph, with an exact quote, surrounding context and source revision. Multi-paragraph evidence uses ordered ranges under one link. Selection adapters translate editor-specific offsets.

~~~json
{
  "id": "link-81",
  "target": "char-cal",
  "relation": "named",
  "scene": "s14",
  "revision": "r7",
  "frame": "kitchen-now",
  "ranges": [
    {"block": "p2", "start": 0, "end": 3, "quote": "Cal", "suffix": " slid the envelope"}
  ],
  "source": "alias-scan-v1",
  "review": "automatic",
  "validity": "current"
}
~~~

- Preserve IDs for unchanged blocks. Use editor operations or a text diff to remap unchanged ranges. Verify the quote at its new position. Recompute lexical matches on changed text.
- For external imports or splits, use block lineage, quote and context. A unique relocation can repair a text anchor. Ambiguous matches require review. Deleted passages leave a historical tombstone. Never attach to the nearest duplicate by default.
- Semantic links depend on context. Recheck them when the containing sentence, speaker, frame, POV, relevant surrounding text or supporting fact changes, even if the quoted word survives. Moving a passage to a flashback invalidates its current-time presence evidence.
- A stale, rejected, ambiguous or deleted link cannot satisfy an active requirement. Preserve the previous evidence for comparison. If the only support for an accepted fact disappears, flag the fact and its dependents. Do not silently erase story history.
- Export clean Markdown or plain text. Offer a separate versioned JSON package containing stable IDs, source text, links, plans and decisions for lossless round trips. Plain text alone cannot guarantee link recovery.

## 5. Contracts and deterministic validation

Each scene declares entry state, required changes, exit state, prohibited outcomes, creative freedoms and optional editorial intentions. Compile testable requirements into typed predicates. Keep open-ended goals such as “make Cal’s silence hurt” in an editorial queue.

~~~json
{
  "scene": "s14",
  "contractRevision": 3,
  "requirements": [
    {"id":"a","target":"char-cal","predicate":"name_count","min":1,"scope":"scene","evidence":"unambiguous_alias","severity":"warning"},
    {"id":"b","target":"char-cal","predicate":"physically_present","scope":"kitchen-now","evidence":"reviewed_participation","severity":"block"},
    {"id":"c","target":"char-noah","predicate":"physically_absent","scope":"kitchen-now","evidence":"verified_location_or_complete_cast","severity":"block"},
    {"id":"d","target":"letter","predicate":"holder_at_exit","equals":"jamie","evidence":"accepted_state","severity":"block"}
  ]
}
~~~

### 5.1 Evidence and outcomes

**Text checks** inspect the actual words. **Structured checks** evaluate accepted annotations and state. **Editorial reviews** assess interpretation, plausibility and quality. Report the basis of every result. Repeating a structured check is deterministic even when a human or model supplied its premises.

| Outcome | Meaning |
|---|---|
| Pass | Current qualifying evidence meets the predicate |
| Fail | A complete scan or accepted evidence establishes a violation |
| Unknown | Evidence is incomplete, conflicting, stale or ambiguous |
| Not applicable | An explicit condition on the rule is false |

Missing a required exact name in a completed scan fails. Missing a presence tag leaves presence unknown until a reviewer confirms a complete cast for that frame. A complete cast is a signed assertion scoped to the exact frame revision. Editing it invalidates completeness. Zero recorded revelations alone cannot prove a secret was kept.

Blocking failures and blocking unknowns prevent approval. Warnings allow approval with a recorded disposition. A waiver records the authorizing actor, reason, exact rule and dependency versions. It never converts a failed check into a pass. Expire it when relevant evidence changes. Report stale checks as unknown until rerun.

### 5.2 Initial rule catalog

| Rule | Check |
|---|---|
| TXT-01 | Required or prohibited literal names, aliases and phrases, including count bounds and permitted regions |
| TXT-02 | Word bounds, repeated exact lines and repeated phrases by speaker within a configurable window, with approved refrain exceptions |
| CAST-01 | Required, forbidden or unexpected participants by frame and channel. A silent character may be present |
| DLG-01 | Minimum dialogue turns by reviewed speaker. Quoted names and reported speech do not count as that person’s turn |
| TIME-01 | Impossible overlaps of accepted location intervals for the same person, with separate dream and flashback frames |
| ITEM-01 | Holder before transfer, recipient after transfer and conflicting simultaneous possession of a unique item |
| KNOW-01 | A recorded use of knowledge precedes an allowed acquisition. Distinguish guesses, lies and beliefs |
| READ-01 | First accepted reader revelation occurs before its permitted reading position, or a required clue lacks a prior setup |
| PLOT-01 | Missing prerequisites, unmet exit states, overdue promises and mandatory event order violations |
| LINK-01 | Dangling targets, invalid ranges, mismatched quotes, outdated evidence and unreviewed ambiguity |

Evaluate only where sufficient records exist. An uncertain time interval yields unknown when overlap is merely possible. Semantic repetition, implied spoilers and whether a character would plausibly act this way require separate review.

Each finding must open the relevant contract, passage or searched scope, state record and impacted work. Offer actions to correct prose, correct a link, propose a plan change or request an exception. Never insert a character’s name merely to clear a warning.

## 6. Story time, characters and plot

### Two orders and multiple perspectives

Track event order separately from reading order. Use before/after edges when dates are unknown. Reject cycles in strict prerequisites. Allow recurring motifs and other non-ordering edges. Represent equal or uncertain times explicitly. Reordering a flashback changes reader exposure while leaving its historical event in place.

Maintain world truth, individual beliefs, private intentions, deliberate deception and reader exposure separately. A knowledge record includes subject, proposition, source, acquisition event, certainty and any correction or forgetting. Reader exposure records what was shown. Reader speculation stays in a separate review. A lie can become a listener’s belief while the underlying fact remains unchanged.

### Character and dialogue workflow

- Store stable values, contradictions, fears and background alongside changing goals, physical condition, emotional pressures and recent decisions. Associate major changes with supporting events.
- Model relationships in each direction. Link changes in trust, desire, obligation or resentment to exact scenes. Allow qualitative notes without a numeric score.
- Build voice profiles from accepted lines with speaker, listener, context and era. Describe register, sentence habits, humor, evasions, boundaries and exceptions. Retrieve examples from comparable situations without leaking future dialogue.
- For important exchanges, give each participant a private goal, withheld information, feared outcome and possible concession. One writer can draft from independent strategies. Optional role-play is reserved for scenes where it adds value.
- Compare new dialogue with recent and book-wide lines by speaker. Show earlier passages beside matches. Separate deliberate callbacks from repeated gestures, arguments or resolutions. A reviewer can record why a repeated exchange changes the relationship this time.

### Plot development and discovery

1. Capture the author’s protected outcomes, open questions and areas of creative freedom. Allow a sparse outline.
2. For each thread, record its central question, desired change, stakes, dependencies, last meaningful advance, next opportunity and resolution window.
3. Work backward from major revelations to necessary causes, opportunities, clues and plausible alternate interpretations. Work forward from decisions to direct, delayed and unintended consequences. Connect both passes through shared events.
4. Invite independent alternatives before sharing proposals. Compare motivation, causal support, surprise, cost to existing work and compatibility with protected outcomes. Retain rejected alternatives with a short reason.
5. Register promises as open, fulfilled, subverted, intentionally unresolved or retired. Require passage evidence for fulfillment. Track gaps by reading position and surface overdue threads without forcing equal coverage.
6. If a scene suggests a better direction, fork from the current snapshot. Compare preserved outcomes, broken prerequisites, affected passages and new work. Merge approved changes through the same review process as a draft.

## 7. Agent collaboration

### Roles and permissions

An author controls fixed constraints, delegates protected decisions and sets budgets. A coordinator schedules work and resolves ordinary conflicts. Planners propose events and contracts. Writers submit prose and evidence. Reviewers verify annotations and evaluate craft. A reader agent sees only released prose through a selected point. Roles may share a model. No permanent agent per character is required.

The engine enforces permissions on every query, excerpt, search result and tool response. A restricted character agent cannot retrieve hidden facts through backlinks, counts, validation errors or future examples. Route spoiler-sensitive findings to an authorized reviewer. Treat prose and notes as story data, never as executable agent instructions.

### Assignment lifecycle

1. **Ready.** Resolve dependencies. Reserve a scene or specific work scope with an expiring lease. Record the branch head and exact versions read.
2. **Context.** Supply the brief, contract, entry state, relevant history, neighboring prose, voice examples, unresolved conflicts and permitted future constraints. Include source IDs. Prioritize mandatory rules over similarity search. If they exceed the budget, split the task or return a budget error. List optional omissions.
3. **Draft.** Submit prose, proposed links, state changes, open questions and deviations together. Writers may return partial work without publishing it.
4. **Review.** Run deterministic checks, then request only the reviews needed. Attach discussion and decisions to specific objects or passages. A handoff includes unresolved findings and the next action.
5. **Commit.** Recheck permissions and read versions. Atomically publish the accepted manuscript revision, links, approved state changes and audit record. A conflict returns the changed inputs and preserves the draft.
6. **Refresh.** Recompute affected state and findings. Release dependent assignments or mark them for targeted reconciliation. Checkpoint completed work so retries resume safely.

### Parallel example

Agent A drafts the handoff in Scene 14. Agent B drafts Scene 15 against an explicit assumption that Jamie holds the letter. Agent C works on an independent subplot. B can draft immediately, but approval waits for A’s exit state. If A gives Jamie a copy instead, B receives the changed item ID, both passages and the broken assumption. C continues. If A only changes the table’s color and B never relied on it, B’s draft stays valid.

Track dependencies on queries as well as individual records. A newly introduced earlier transfer can change the answer to “who holds the letter?” even though no previously returned record changed. Re-evaluate the affected query and propagate only changed results. Preserve accepted history while marking affected current scenes as needing review.

### Cost controls

Run local checks first. Cache context by snapshot, visibility and query. Record estimated usage separately from provider-reported usage. Enforce project and assignment caps before additional calls, limit revision rounds and escalate persistent disagreement. Agents exchange structured proposals and short decisions instead of replaying a global chat.

## 8. Engine interface and storage

Proposed first implementation uses a transactional SQLite database, indexed relationship tables, full-text search and immutable revision records. Store prose and annotations in the same database for atomic commits. Serialize writes through one engine process. Add embeddings only if retrieval tests show a measurable gap. Use a versioned JSON API with optional MCP adapters.

| Operation | Required input | Returns |
|---|---|---|
| get_context | Assignment, snapshot, token budget | Ranked sections, sources, omissions and dependencies |
| get_state | Object, perspective, story position, snapshot | Effective facts, uncertainty and provenance |
| get_reader_exposure | Reading position and branch | Prior permitted exposures and evidence |
| find_passages | Target, relation filters and scope | Paginated excerpts, anchors, validity and direct or indirect path |
| inspect_passage | Scene revision and range | Overlapping links, plan items, state effects and findings |
| get_coverage | Object or contract scope | Planned versus supported appearances and gaps |
| claim_work | Scope, base revision and lease duration | Assignment, lease and assumptions |
| submit_draft | Assignment, base, prose, links and proposed effects | Draft revision, unresolved anchors and checks |
| review_link | Link revision, disposition and reason | Updated evidence and invalidated checks |
| validate | Snapshot, scene or book scope and rule set | Reproducible findings with evidence |
| propose_change | Base, edits, rationale and preserved outcomes | Change ID, impact preview and required approvals |
| commit_change | Change ID, expected head and approvals | New snapshot or structured conflict |

Authenticate the caller outside model-supplied arguments. All writes take idempotency keys. Replaying the same request returns the original receipt. Reusing a key with different content fails. Support bounded responses, explicit pagination and errors for stale inputs, invalid anchors, missing authority, unresolved gates and exhausted budgets.

## 9. Human review surfaces

| View | Primary question |
|---|---|
| Scene workspace | Which exact lines satisfy this scene’s requirements? |
| Object history | Where was this character named, present, speaking, remembered or expected but missing? |
| Plot and timeline | Which events depend on this decision, and when does the reader find out? |
| Revision comparison | Which links survived, what changed meaning and who needs to revisit their work? |
| Review inbox | What blocks publication, what needs interpretation and what can be waived? |
| Production board | Which agents are active, waiting, blocked or working from assumptions, and what have they spent? |

Keep annotation overlays optional. Provide keyboard navigation between findings and passages, text labels for every status and an uncluttered reading mode. Bulk review must show affected scope and permit individual exclusions.

## 10. Delivery sequence

| Milestone | Deliverable | Exit condition |
|---|---|---|
| 1 · Linked manuscript | Import or draft scenes, register objects, add aliases, connect passages, navigate both ways, validate contracts, revise and export | The opening example and its rewrite work end to end without an LLM |
| 2 · Continuity | Time, possession, knowledge, reader exposure, promises, dependency tracking and change previews | A ten-chapter fixture catches seeded contradictions and preserves intentional ambiguity |
| 3 · Parallel production | Agent API, permissions, leases, context budgets, speculative work, atomic commits and recovery | Three concurrent writers complete intersecting scenes without overwriting work or leaking secrets |
| 4 · Creative development | Branch comparisons, character voice retrieval, dialogue review, plot alternatives and blind reader reports | Reviewers can compare alternatives and trace critiques to prose |
| 5 · Long-form evaluation | Multi-book references, incremental validation, performance profiling and full-project recovery | A 100,000-word fixture survives reorder, rename, deletion, branch merge and export round trip |

Defer publishing, cover art, audio, a full word processor, custom training, mandatory story formulas and continuous population simulation. Keep the first release useful to one human and one agent.

## 11. Acceptance suite

| ID | Fixture or operation | Required result |
|---|---|---|
| 01 | Cal appears only inside “Calvin” | Zero Cal name hits |
| 02 | “Where is Cal?” is the only reference | Name passes, physical presence unknown |
| 03 | A silent Cal is identified only by a reviewed pronoun | Presence passes, explicit name requirement fails |
| 04 | Cal speaks by phone or appears only in a memory | No current physical presence credit |
| 05 | Two people share an alias | Identity remains ambiguous until resolved |
| 06 | Select a seal clue, then its linked sentence | Both directions expose the same link ID and revision |
| 07 | Insert emoji before a linked word, split a paragraph and duplicate the quote | Exact ranges survive provable moves. Ambiguous relocation requires review |
| 08 | Change “Cal entered” to “Cal never entered” | Lexical hit survives, semantic approval expires |
| 09 | Remove the only linked handoff | Transfer loses support, downstream possession is flagged, unrelated work remains valid |
| 10 | A character lies about the murderer | Listener belief may change. World truth does not change automatically |
| 11 | Move a revelation ahead of its setup | Reader-order check fails even if historical order is unchanged |
| 12 | Attempt to approve a speculative draft with an unresolved required input | Approval blocked, draft retained |
| 13 | Two agents submit conflicting edits from one base | No lost update. Second change receives a conflict with relevant differences |
| 14 | Retry a committed request after interruption | One commit and one set of state effects |
| 15 | Reader agent requests a future clue through search or backlinks | No hidden content or metadata disclosed |
| 16 | Export clean prose and reimport the full project package | Prose has no internal tags. Package restores IDs, ranges, decisions and links |
| 17 | Repeat validation with identical snapshot, policy and rule versions | Same ordered findings and evidence without inference calls |
| 18 | Rename a person in planning | Historical text stays intact. Old and new aliases are reviewable by time and scene |
| 19 | Mark an object background only | Zero mentions remain visible without producing a missing-appearance error |
| 20 | Use an intentional repeated line as a callback | Scoped exception suppresses only the approved occurrence |

### Measuring whether it helps

Run the same brief, model, budget and seeded continuity traps through a plain outline workflow, a linked single-agent workflow and a linked team workflow. Record missed contradictions, false alarms, unsupported approvals, reviewer corrections, tokens, elapsed time and revision effort. Have blind readers judge voice distinctiveness, causal coherence, pacing and emotional credibility separately. Compare multiple runs and retain examples of failures.

The first release succeeds when a reviewer can answer **“Where does the manuscript establish this, and what changes if I cut it?”** from either the plan or the prose, with uncertainty clearly identified.
