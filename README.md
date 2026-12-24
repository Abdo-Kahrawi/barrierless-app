# Barrierless

Learn words the way children do, by watching them happen. There are no translations.

Lessons are grouped by language, then level, then situation (`scenes/catalog.json`). Each one
lets you watch first, then brings you into the conversation.

- **Español: Greetings at the door** (Madrid): a café customer and a waiter (*¡Buenos días! ¿Qué tal?
  Muy bien, gracias.*), then three friends meeting (*¡Hola! ¿Qué tal? Bien, gracias. ¿Y tú?
  Me llamo Marta. ¡Encantada! ¡Hasta luego! ¡Adiós!*). Then Carmen, the host mother, greets you at
  the door, asks how you are and your name, and says it back to you.

- **Français: Greetings at the door** (Paris): you walk down a Paris street. A waiter says *bonjour* as you pass,
  and Hugo and Camille greet each other (*Bonjour ! Salut ! Ça va ? Ça va bien, merci. Et toi ?*).
  Then you knock at number 12, where your host family lives. The father, Laurent, opens the door and
  you have a real conversation with him: he is an AI character (Claude) who only speaks French, keeps
  it simple, and never corrects you openly. If you say *"je suis bon"*, he answers
  *"Ah, tu vas bien ? Super !"*, modelling the right words the way a person would.
- **English: Sharing apples** (a forest): Mia offers Leo an apple ("Yes, please!" with a nod) and Sam ("No, thank you."
  with a raised palm) before she turns to you: *"Would you like an apple?"*
- **English: Greetings at the door** (a city street): you pass Tom and Anna greeting each other, then the father at number 12
  greets you and you answer.

You answer out loud, and at the end you can play back your own voice.

## AI characters

Characters in a `converse` step think with Claude (`claude-opus-5-5`) through the local server
(`tools/server.mjs`). Each one has a brief in its scene file (`"agents"`): who they are, the
situation, the goals of the exchange, and how to close it. They answer with a line, a gesture,
and (for the developer) the recast they used; the server console prints each line.

The family in the breakfast scene shares one model (`claude-sonnet-5-6`, one call per turn): the scene's `agents.familia` holds
what is around them and a short memory for each person, and they remember what you tell them during the scene. A question with
`"group": "familia"` lets anyone at the table answer; each branch's `means` tells them what that answer stands for.

To turn them on, sign in once with Anthropic's CLI (`brew install anthropics/tap/ant`, then
`ant auth login`), or put `ANTHROPIC_API_KEY=...` in a `.env` file (it is never committed).
Without either, the scene still works with its scripted lines.

## Run it

Double-click `start.command` (or run `npm install` once, then `npm start`) and open
http://localhost:5173 in Chrome. Allow the microphone. Needs Node.js.

## Human-sounding voices (ElevenLabs)

The characters fall back to the browser's built-in voices, which sound robotic. To use ElevenLabs:

```bash
cp -n .env.example .env                    # then paste your key after ELEVENLABS_API_KEY=
node tools/make_voices.mjs desayuno --dry  # how many lines are missing, and how many characters they use
node tools/make_voices.mjs desayuno hola   # record them into audio/<scene>/ (only new or changed lines)
```

Lines that can't be recorded ahead (AI replies, the learner's name) are spoken live through the local server
(`POST /api/voice`) and kept in `audio/live/`. The key stays on the server; the browser never sees it.

Each character's voice is the `"eleven"` voice id in its scene file; `"speed"` (0.7 to 1.2, normally 0.9) makes one slower or faster. Swap in any voice id from your ElevenLabs library. For a line that needs acting, add `"tone": "gasps, panicked, in a hurry"` to its `say` step and record again.

## How it's built

| Path | What it is |
|---|---|
| `scenes/*.json` | Scene scripts: actors, camera, and steps such as `walk`, `say`, `gesture`, `pick`, `hand`, `ask`, `door`. Plain data, so an AI can write new scenes later. |
| `src/director.js` | Plays a scene script step by step; walking uses simple steering so characters go around each other. |
| `tools/server.mjs` | Local server: serves the app and runs the AI characters (`POST /api/talk`). |
| `src/human.js` | Realistic people: Quaternius Universal Base Characters + Universal Animation Library (both CC0, in `assets/`), with clothes painted on by body zone, head look, arm IK and gestures. |
| `src/person.js` | People: clothing (shirts, sweaters, open jackets, belts), faces with eyes that look and blink, articulated fingers, arm IK, and gestures (nod, shake, wave, palm "no", thumbs up, shrug, beckon, laugh). |
| `src/worlds/forest.js` | Forest: sky, rolling ground with a dirt path, wind-blown grass (instanced), trees, the apple tree. |
| `src/worlds/street.js` | City street (generic or Paris: Haussmann facades, balconies, mansard roofs, café terrace, Morris column), traffic, and the family house whose door opens. |
| `src/actors.js` | Shared actor base, the squirrel, apples. |
| `src/voice.js` | Character speech, speech recognition, and recording the learner. |
| `src/audio.js` | Synthesized sounds: forest wind and birds, city traffic, knocks, a door creak. |
| `audio/music/home.m4a` | Home page music: the piano version of "Morning Sky" (CC0) from [OpenGameArt](https://opengameart.org/node/179462). |
| `logos/` | Logo concepts. Open `logos/index.html`. |
| `vendor/three.module.js` | Three.js r160. No build step and no npm install. |

**Standards:** every scene must meet [STANDARDS.md](STANDARDS.md). `node tools/check.mjs desayuno` plays a scene through every answer and reports what breaks them.

Testing: `http://localhost:5173/?answers=yes,apple` plays the apple scene with automatic typed answers;
`?scene=hello&answers=hello,good` and `?scene=bonjour&answers=bonjour,je suis bon` do the same for the other scenes.

## People

Characters are Microsoft **Rocketbox** avatars (MIT licence, `assets/rocketbox/`): everyday bodies in real
clothes, with motion-captured idle, walking, talking, waving, nodding, head-shaking and shrugging
(`assets/anim/rocketbox.json`, built from the library's FBX clips by `tools/convert-anims.html`).
`src/everyday.js` loads them; head-turning, arm reaching and the other gestures are shared with the
older characters in `src/human.js`. A scene picks a person with `"avatar": "Female_Adult_05"`;
`tools/people.html` shows any of them side by side. `tools/hands.html?mode=hold|offer|pick|eat|point|thumbs` is a close-up of one hand (finger poses, wrist, the apple and its bites).

Greetings between people are scene steps: `{"do": "handshake", "a": "marta", "b": "lucia"}` and `{"do": "hug", "a": "pablo", "b": "lucia"}`.
