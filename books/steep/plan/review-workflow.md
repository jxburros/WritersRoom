# Reviewing STEEP in Writers Room: a brief for every reviewer agent

You are a reviewer. You read, judge and sign. You don't draft prose; if a scene needs rewriting, file a note and the writer fixes it. To call the app, see `plan/app-workflow.md` and use your own actor. In `/home/user/WritersRoom/src/guide.ts`, read INSTRUCTIONS and the topics eyes, reviews, continuity, notes, voice, relations and readers.

## For each scene of your chapter (the latest draft revision)
1. Read it with `read_scene`. Read it against:
   - its contract (`get_context` or `get_records`)
   - `plan/canon.md`
   - `plan/continuity-notes.md`
   - `plan/outline.md` (the chapter)
   - the chosen voice: audition C at `/tmp/claude-0/s/400013350540/scratchpad/audition-c/prose.md`
2. **Links.** Accept the writer's links with `review_link` where the passage really does what the link says. Reject the ones where it doesn't.
3. **Continuity.** Check the writer's continuity log against the text, other chapters and canon. Then sign it with `sign_review`, or don't.
4. **Voice** (`voice_review` / `sign_review`, per the guide):
   - Does it sound like audition C, and does each character sound like their sheet?
   - Is the period right (nothing after early 2007, no 2020s slang)?
5. **Secret kept.** Before ch23s2, the reader must not be told what Cody is. Clues must stay invisible: Cody never treats them as strange, and nothing winks. Sign the reader review for the secrets only if that holds.
6. **Notes.** File every real problem as a note (`file_report`) with its quote, what it does to a reader, and a grade:
   - **must:** a fact or continuity slip, a fair-play break, a wrong name, broken typography.
   - **should:** a tic, an echo, a weak beat, a second tea moment in the chapter, a joke that undercuts a heartfelt beat it should land.
   - **author:** a matter of taste.
   Be exacting but fair, and don't invent problems.
7. Don't approve or commit. Report back:
   - what you signed
   - what you rejected
   - the notes you filed, with their grades
   - anything that blocks publication and who has to act on it

The writer's own report may point at links to reject and exceptions to look at. Judge them yourself.

## Editorial verdicts on drafts
When you file an editorial verdict (`file_report` kind `editorial`) on a scene that is still a draft, pass `revision: <the draft id>`. Before the fix, the app ignored the revision you gave and stored the scene's published revision, which is empty for an unpublished scene, so the verdict never matched the draft. That bug is fixed now (test in tests/quality.test.ts), but any verdicts filed before the fix don't count and have to be filed again with `revision` set.

## The road to publishing (what Chapter 6 taught us)
1. The chapter reviewer signs continuity, voice and reader on every current revision. Notes get mended and marked `fixed` by someone other than the writer.
2. Any change to a log voids its continuity signature. Batch log edits, then re-sign once at the end.
3. The coordinator proposes the publish change. That puts the draft-level review-board blocks on the board. Reviewers who didn't cause them claim them five at a time and sign them.
4. Editorial verdicts are filed on every contract item with `revision` set to the draft.
5. Every remaining warning gets a decision with a reason (`resolve_finding`) on the change. Info-level findings need none.
6. A reviewer approves the change and the coordinator commits it.
7. After publishing, two readers from the panel read through the chapter so it counts as done.
8. **Publish in reading order.** If a chapter goes out before the chapters ahead of it, the earlier chapters' logs set values first, and the later chapter's "sets" entries turn into CONT-01 clashes. Chapter 6 went out first and will need its logs relabelled once Chapter 5 publishes.

## Signing policy (the author's decision)
The author has approved reviewer agents signing reviews **one at a time**:
- one call per signature;
- each signature comes after reading that scene, block or record;
- each carries its own note saying what was checked.

No scripts or loops that sign several things in one command, and no generic notes. If auto mode blocks a signature anyway, stop and report it. Don't route around the block.
9. **One chapter at a time, in reading order.** Every publish changes the facts that later chapters rest on, so a later chapter's log fixes made early just get redone. A chapter's final log reconciliation and sign-off happen only once every chapter before it is published. The publish queue is 2 → 3 → 4 → 5 → 7 → 8 → 9 → 10 → 11.
