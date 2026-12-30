# Working on STEEP in Writers Room: a brief for every writer agent

The novel lives in the Writers Room app, the engine in this repository. The app's project is the source of truth. The Markdown files in `chapters/` are working copies; keep yours in step with what you submit.

## Talking to the app
- Helper: `/tmp/claude-0/s/400013350540/scratchpad/wr <your-actor> <operation> '<json>'`. You can also pass `@/path/file.json`; keep your JSON files in `/tmp/claude-0/s/400013350540/scratchpad/<your-actor>/`.
- Operation list with schemas: `T=$(node -e 'console.log(require("/tmp/claude-0/s/400013350540/scratchpad/tokens.json").find(x=>x.name=="<your-actor>").token)'); curl -s http://127.0.0.1:47350/api/v1/ -H "Authorization: Bearer $T"`. Never print or copy a token anywhere.
- How the app works: read `/home/user/WritersRoom/src/guide.ts`. Start with INSTRUCTIONS and the `lifecycle` steps, then the topics continuity, relations, voice, notes and eyes.

## The voice (chosen by the author; the app's VOICE-02 measures every scene against it)
**Audition C** is revision `rev_8t7wv2e0` of scene s1, with the text in `/tmp/claude-0/s/400013350540/scratchpad/audition-c/prose.md`. Read it before you write a word.
- It is punchy and funny. Sentences are short. It uses lists, ranked asides and fast comic timing.
- Cody performs so hard for the reader that you start to see what he's covering.
- Now and then the act slips. Something plain, true and sad shows, and then he grabs the next joke.
- Everything else in `plan/style.md` still holds: first person, past tense, 2006 teen talk, one tea moment per chapter, and no winking at clues.

## What to read
In `plan/`: canon.md (it wins every conflict), outline.md (your chapter), scene-map.md (scene ids), continuity-notes.md (facts the drafts established, which you must respect), characters.md, tea-symbolism.md, and mythology.md (for clues). Use `record-ids.md` for links once it exists; another planner is still writing it.

## Steps for each chapter
1. `claim_work` with every scene of your chapter in the scope. Release it with `release_work` when you're finished, so you don't block anyone. Don't hold scenes outside your chapter.
2. Use `get_context` for each scene.
3. Fit your prose to the chapter's scenes in scene-map.md.
   - If the prose's natural breaks fall differently, move the prose to fit the scenes.
   - If a scene truly has to change, adjust its title or summary with `put_records`, and say so in your report.
   - Don't add or delete scenes without saying so in your report.
4. Call `submit_draft` once per scene. Send plain paragraphs separated by blank lines, plus:
   - a `continuity` log (the guide's continuity topic says what goes in it);
   - links where record ids exist: named, present and speaks for people, sets_up for clues, echoes for motifs.
5. Fix every banned phrase or name the app reports. Look at VOICE-02 and CRAFT findings, and fix what's fair.
6. **Don't publish or commit.** Reviewers will do second reads.
7. Add any new facts your chapter invents to `plan/continuity-notes.md`, under a heading for your chapter. Append only; other agents are editing the same file.
8. Write the final text of the chapter to `chapters/NN.md`, with a heading line `# Chapter N: Title` and `* * *` between scenes.

## House rules
- No stock AI names: check every new proper noun with `check_names`.
- No stock phrases (the app reports them).
- Keep to the period: nothing later than early 2007.

## Note on VOICE-02 "comparisons, baseline 0"
That baseline is right; the measurement isn't broken. Outside of dialogue, audition C has no "like a / as if / the way you" comparisons, and the whole text has one. Voice C gets its laughs from lists, rankings, timing and blunt statements, not from similes. So keep comparisons rare. Earn each one, and put it in somebody's mouth where you can.

## Lessons from the first round (do these in your FIRST submission)
- **Plot entries in every continuity log.** For every arc or subplot a scene touches, file a plot entry saying where it stands, or a "leaves" entry with the reason. This always includes arc-cody and arc-romance, plus any `sp-*` subplot, promise or thread the contract names. A log without them fails CONT-03, and fixing it later voids the reviewer's continuity signature.
- **Link every planned event attached to your scene** with `depicts`. `get_context` lists them. Without the link the scene fails CONT-04.
- **Submit each link once.** Duplicate links make reviewers reject dozens of copies.
- **Log the small numbers and names,** or set them aside with asides, so CONT-05 stays quiet.
- **Read `plan/canon.md` again just before you submit.** It grows while you work.
- **"sets" or "changes": label by what earlier scenes already set.** Only use "sets" for a fact that no earlier scene has set. If an earlier scene, in this chapter or before it, already set a value (someone's whereabouts, an arc's "stands", what someone knows), log the new value as "changes", or "carries" it on. Each scene validated alone won't catch this. It fails only when the whole chapter is checked as one publish change.
- **When you relabel "sets" as "changes", don't use merge.** merge:true replaces an entry only when its subject, about and does all match, so sending a "changes" entry with merge keeps the old "sets" entry beside it. Rebuild the scene's whole log with `log_continuity` (no merge) instead.
