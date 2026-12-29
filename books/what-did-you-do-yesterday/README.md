# What Did You Do Yesterday

Book one of a planned young adult trilogy. **Read `manuscript.md` first.** Everything in `plan/` gives the story away, and so does the Writers Room project.

| File | What it is |
|---|---|
| `manuscript.md` | Act one, chapters 1 to 9, in one file |
| `chapters/` | The same chapters, one file each |
| `plan/outline-chapters-10-36.md` | The rest of book one, chapter by chapter, with a table of plants and payoffs, and what was changed and why |
| `plan/story-bible.md` | World, cast, voices, the secret, the trilogy in short |
| `plan/trilogy.md` | Books two and three |
| `plan/almanac.md` | Barrow's Almanac: epigraphs, 45 more entries, and which of them are clues |
| `plan/style.md` | House style |
| `plan/act-one.md`, `plan/revision-2.md` | The plan chapters 1 to 9 were written from, and what the second revision decided |
| `writers-room/` | The book as a Writers Room project: cast, places, what happened when, every scene with its facts on record, and every review |

Where two plan files differ, the outline is the newest and wins.

To open the project, build the app as the main README says, then:

```bash
node dist/cli.js serve --folder books/what-did-you-do-yesterday
```

After changing a chapter, make `manuscript.md` again and see which scenes the project has otherwise:

```bash
node books/what-did-you-do-yesterday/sync.mjs
```

Those scenes go into the project as drafts (`submit_draft`, with their facts), so that whatever they touch comes up on the review board. Once they are published there, both have the same text again.
