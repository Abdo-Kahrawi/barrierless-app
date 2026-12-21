# Barrierless

Learn words the way children do, by watching them happen. There are no translations.

There are two scenes. Each one lets you watch first, then brings you into the conversation.

- **apple** (a forest): you stand by an apple tree while Mia, Leo and Sam arrive. Mia offers Leo an
  apple ("Yes, please!" with a nod) and then Sam ("No, thank you." with a raised palm), so you see
  *yes* and *no* happen before anyone asks you. Then Mia turns to you: *"Would you like an apple?"*
- **hello** (a city street): you walk down a busy street and pass Tom and Anna greeting each other.
  Then you knock on the door of number 12, the father opens it and greets you, and you answer.

You answer out loud, and at the end you can play back your own voice.

## Run it

Double-click `start.command`, or run:

```bash
./start.command        # serves on http://localhost:5173 and opens your browser
```

Use **Chrome** for voice answers, because it has speech recognition. Allow the microphone when asked.
In browsers without speech recognition, a text box appears instead.

## Human-sounding voices (ElevenLabs)

The characters fall back to the browser's built-in voices, which sound robotic. To use ElevenLabs:

```bash
cp .env.example .env            # then paste your key after ELEVENLABS_API_KEY=
node tools/make_voices.mjs      # renders every line into audio/apple/ (re-runs only render new lines)
```

Each character's voice is the `"eleven"` voice id in `scenes/apple.json` (Mia = Rachel, Leo = Adam). Swap in any voice id from your ElevenLabs library.

## How it's built

| Path | What it is |
|---|---|
| `scenes/*.json` | Scene scripts: actors, camera, and steps such as `walk`, `say`, `gesture`, `pick`, `hand`, `ask`, `door`. Plain data, so an AI can write new scenes later. |
| `src/director.js` | Plays a scene script step by step; walking uses simple steering so characters go around each other. |
| `src/person.js` | People: clothing (shirts, sweaters, open jackets, belts), faces with eyes that look and blink, articulated fingers, arm IK, and gestures (nod, shake, wave, palm "no", thumbs up, shrug, beckon, laugh). |
| `src/worlds/forest.js` | Forest: sky, rolling ground with a dirt path, wind-blown grass (instanced), trees, the apple tree. |
| `src/worlds/street.js` | City street: shopfronts, sidewalks, traffic, lamps, trees, and the family house whose door opens. |
| `src/actors.js` | Shared actor base, the squirrel, apples. |
| `src/voice.js` | Character speech, speech recognition, and recording the learner. |
| `src/audio.js` | Synthesized sounds: forest wind and birds, city traffic, knocks, a door creak. |
| `logos/` | Logo concepts. Open `logos/index.html`. |
| `vendor/three.module.js` | Three.js r160. No build step and no npm install. |

Testing: `http://localhost:5173/?answers=yes,apple` plays the apple scene with automatic typed answers;
`?scene=hello&answers=hello,good` does the same for the hello scene.
