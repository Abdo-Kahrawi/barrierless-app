# Barrierless: how to work here

Before creating or changing a scene, a place, or how people move, read **STANDARDS.md**. It holds the owner's standards; they should never have to repeat them.

1. Start from the closest finished scene: `scenes/hola.json` (street, greetings) or `scenes/desayuno.json` (seated, food). Reuse existing actions, people and places. Only add a new movement when nothing existing fits.
2. After each change run `node tools/check.mjs <scene>`. Changes to `src/` affect every scene: run it with no name.
3. A new scene is not finished while it has a FAIL. Fix the cause in the shared code, not with a workaround in one scene, so every later scene gets the fix. Never loosen `tools/limits.json` to make a scene pass; ask the owner.
4. Then look at it: `tools/play.html?scene=<name>&answers=...&shots=5,12,30` draws those moments. The check cannot see whether something looks natural.
5. Report remaining FAILs and warnings honestly, including ones that were there before.
6. When the owner corrects something, fix it **and** add the rule to STANDARDS.md. If it can be measured, add it to `tools/check.mjs` too.
