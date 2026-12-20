# Barrierless

Learn words the way children do, by watching them happen. There are no translations.

This MVP is one scene for the word **apple**. You walk through a forest with two friends, Mia and Leo.
A squirrel eats a fallen apple, Leo picks one and eats it, and Mia offers you one and asks
*"Would you like an apple?"* You answer out loud. Then she asks you to say *apple*, and at the end
you can play back your own voice.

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
| `scenes/apple.json` | The scene script: actors, camera, and steps such as `walk`, `say`, `pick`, `eat`, `ask`. Plain data, so an AI can write new scenes later. |
| `src/director.js` | Plays a scene script step by step; walking uses simple steering so characters go around each other. |
| `src/world.js` | Forest: sky, rolling ground with a dirt path, wind-blown grass (instanced), trees, the apple tree. |
| `src/actors.js` | Stylised people (jointed limbs, faces that blink, two-bone arm IK so hands really reach things), the squirrel, apples. |
| `src/voice.js` | Character speech, speech recognition, and recording the learner. |
| `src/audio.js` | Synthesized forest sounds: wind, birds, crunch. |
| `logos/` | Logo concepts. Open `logos/index.html`. |
| `vendor/three.module.js` | Three.js r160. No build step and no npm install. |

Testing: `http://localhost:5173/?answers=yes,apple` plays the whole scene with automatic typed answers.
