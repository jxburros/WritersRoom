# STEEP: Style Guide (for every chapter writer)

Read `concept.md` and `tea-symbolism.md` first. This file covers how the book sounds.

## Point of view and tense

First person, past tense, Cody Weller. He's telling it from a little after the events, close enough that it still stings and far enough away to be funny about it. He never says "if I'd known then" or "little did I." He can't point ahead to the reveal, because the narration has to be honest about what he noticed at the time, and he didn't notice much.

## Witty but heartfelt: the mechanics

- **Joke, then truth.** Cody's default rhythm is a quick joke followed by one plain sentence that tells the truth. Don't add a third beat that explains the truth.
- **Humor is deflection.** Cody is funniest when he's scared. The reader should learn to hear the panic under the bits.
- **The crack.** At key moments (four or five in the whole book) the joke doesn't come. He reaches for one and it isn't there, and the prose goes short and bare. These moments only land because the jokes are reliable everywhere else, so don't spend them early.
- **Specific beats clever.** The humor comes from exact 2006 objects and exact people: Hot Topic, a Razr's battery dying, the Fig Newtons in his swim bag. Never write a generic quip that could come out of any teenager's mouth.
- **Tender means attentive.** Cody notices small things about other people, like a chewed hoodie cuff or eyeliner smudged on one side only. Let that noticing carry the love, and keep adjectives about feelings out of it.

## Sentences

- Mix lengths. Run-on comic riffs with commas piling up, then short sentences when something hurts.
- Concrete nouns and active verbs. Keep "very / really / just / almost / a little / quite" rare; the repo counts hedges.
- Cut the stock body language the repo flags in `habits.ts`: nods, shrugs, sighs, grins and smirks, raised eyebrows, clenched jaws, rolled eyes, swallowing, "took a breath," "nobody said anything," "stopped." Find the specific gesture this person would make.
- Watch the frames `habits.ts` counts: "as if / as though," "the way you would," "like a man who," "it wasn't X, it was Y," "something like." Use each sparingly, and never twice in a page.
- No tea metaphors for things that aren't tea (see the tea file). Similes should come from Cody's world: chlorine, lane lines, starting blocks, the Ohio River, gym bags, Sonic.

## Dialogue

Teenagers in 2006 talked in fragments, interrupted each other, said "dude" too often, and quoted *Napoleon Dynamite* and *Anchorman*. Use "said" and keep dialogue tags out of the way.

**Never use (post-2007 or anachronistic):** rizz, vibe check, vibes (as a noun for mood), lowkey/highkey, slay, no cap, bussin, sus, simp, stan, yeet, it's giving, main character energy, ate (as praise), bestie, deadass, bet (as "okay"), cringe (as adjective), extra, basic, salty, on fleek, living rent-free, ghosting, FOMO, selfie, hashtag, woke, toxic, gaslighting, triggered, "I can't even," "literally shaking," and *"spill the tea" or "the tea" meaning gossip* (forbidden in this book above all others). Also nothing about smartphones, apps, Facebook walls (it's still mostly college-only), YouTubers, Twitter, or "texting" as an effortless thing. Texting is T9 on a Razr, costs money, and is rationed.

**Period-plausible:** dude, man, sketchy, lame, legit, random, sick, tight, sweet, poser, scene kid, emo (as a slur and as a badge), whatever, my bad, owned / pwned, creeper, that's hot, "your mom," rawr (scene kids, ironic), Chuck Norris facts, "git-r-done" (rural Ohio dads), BRB/TTYL said aloud as a joke, "away message," "Top 8," "burn me a CD," "IM me." Period homophobia ("that's so gay," "no homo") can appear when it costs something on the page. Never use it as color.

## Chapter shape

- **3,000–4,500 words** per chapter.
- Each chapter turns on a single change: what Cody believes, wants, or can't ignore.
- Scene breaks get a centered `* * *`. Use one to three per chapter. Don't bridge time with summary when a break will do.
- End chapters on an image or a line of dialogue. Avoid a cliffhanger question or a "little did I know."
- One tea moment per chapter at most (see `tea-symbolism.md`).

## The hidden secret: fair play

- **Cody doesn't notice his own clues.** He reports them in passing, inside jokes, at the end of a paragraph that's about something else. He doesn't remember his mother's face, he loses an afternoon, nobody brings up his worst moment, and he moves on to the next sentence.
- **No winking.** No ominous paragraph endings, no "I didn't think about it again," no italics on a clue.
- Plant at least one clue every two chapters. A reader on a reread should feel the book was honest.
- After the reveal (~75–80%), Cody can look back at a few clues in narration. Pick three at most, and let it hurt.

## Romance heat level

YA. Longing, hands, almost-kisses, kissing. The emphasis is on being seen and on not being forgotten. Nothing explicit, and the scene fades out before anything beyond kissing. The ache comes from what goes unsaid, not from what's shown.

## Banned phrases and names

- No phrase in `src/core/craft/phrases.ts`, in narration or dialogue. That includes the breath someone didn't know they were holding, a shiver down the spine, time standing still, a heart skipping, a smile not reaching the eyes, "couldn't help but," "in that moment I knew," and the rest. Read the file.
- Also avoid: "padded across the room," "a single tear," "let the words hang," "the world fell away," "electric" touches, "something broke inside me," "home is a person," "I'd never felt so alive," "butterflies in my stomach," "drowning" as a feeling (he's a swimmer, so make it literal or leave it out), "it was the best/worst day of my life," "he was everything," "he tasted like," and eyes described as pools, oceans or storms.
- **Names:** before naming any person, place, band, business or thing, grep `src/core/craft/names.ts`. Note that words like *lethe, mnemosyne, persephone, forgetting, remembering, veil, threshold, willow* are on its watch list. Keep the myth unnamed, as concept.md requires.

## Sample paragraphs

**Funny**
> Coach called swimming a lifestyle, which was his way of saying he'd seen my lunch. My lunch was a gallon of gas-station sweet tea and a sleeve of Fig Newtons, and I defended it harder than other guys defended their trucks. "It's hydration," I told him. He said it was diabetes with a handle. I said that was the meanest thing anybody had ever said to the jug, and the jug had been through a lot. It had lived in my Corolla since August. Then I swam forty lengths of butterfly to prove tea was a performance enhancer, and afterward I threw up behind the diving well. Nobody brought it up later. Nobody ever brought anything up later. I figured that meant people liked me.

**Tender**
> His grandmother's kitchen smelled like burnt toast and wet leaves. He poured me a cup of the black stuff without asking, and I drank it without complaining, which for me counts as a vow. It tasted like a pencil somebody had cried on. He watched me get through half of it before he said, "You flinched in fifth period. When she called on you." Nobody notices when I flinch. That's the whole point of me. I reached for a joke the way I'd reach for a light switch in a house we'd moved out of, and my hand found wall. He'd kept it. Out of a whole day, he'd kept my worst two seconds, and he was holding them out to me carefully, with both hands, like they were hot.

**Eerie**
> The pool was drained by October, so I don't know why I went. The gate was padlocked, same as always, and I was on the inside of it, standing at the deep end in my socks. I didn't remember climbing. My palms smelled like rust. Down at the bottom, by the drain, somebody had set a Styrofoam cup of tea, and it was steaming in the cold, one thin white thread going straight up with no wind to bend it. I said hello. I'm not proud of that. Then I counted the lane lines, eight, like always, and went home and slept eleven hours. By breakfast I'd decided it was a dream, and the socks went in the wash with everything else.
