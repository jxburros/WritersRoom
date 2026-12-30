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
