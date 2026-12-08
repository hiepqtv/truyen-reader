# Hbook QT AI → Gemini: development branch

## Branch and return point

- Development: `experiment/hbook-qt-ai-gemini`, worktree `/workspace/hbook-qt-ai`.
- Existing reader/fixes: `experiment/hbook-fanqie-public`, worktree `/workspace/truyen-reader`.
- Branch point: `2618ce1b19f4f8fe8c9be5859da4b22f83700046`, Hbook Build 293, descended from the packaged Build 288 baseline `ab002a3`. Do not return to `main` for this work.
- Both worktrees are usable independently. Fix the reader in the original worktree and commit on its branch. Bring a selected fix into this development branch with `git cherry-pick <fix-commit>` after inspection; do not reset or force-push either branch.
- Only the separate `Validate Hbook QT AI development` workflow runs on this branch; it checks syntax and reader/QT tests without creating an IPA or release. Keep the existing branch's build workflow and release behavior unchanged until the QT runtime is ready for a device build.

## Initial implementation

`qt/qt-terms.js` is an independent, side-effect-free foundation for confirmed names and story terms. It parses the same first-definition-wins TXT convention as the reader, reports bad/duplicate lines, indexes overlapping terms, prioritizes story definitions over common names, retains source offsets and creates/validates independent protected slots for every occurrence. It rejects lost/duplicated/modified slots; it does not replace pronouns globally.

The core is usable from Node and a browser. It is deliberately not loaded by the reader yet. Existing prompts, dictionary files, saved chapters, reading position, fonts, bundle ID, native credentials and API behavior are unchanged. No third-party engine code, dictionary or model weights are bundled.

Validation: `node --test tests/hbook-qt-terms.test.cjs` and the existing reader suites. In restricted local environments use `node --test --test-isolation=none tests/*.test.cjs safari-extension/pronouns.test.cjs`.

## Following stages

1. Add the large QT dictionary engine with separate VP/Name/HV/Pronouns/Rule sources, source-to-target mapping and explicit precedence. The 844-entry user dictionary stays the story overlay. Never send the entire shared dictionary to Gemini. Resolve distribution rights before packaging external data.
2. Integrate an iOS local runtime/tokenizer with cancellation, sentence/token limits and protected-term checks. Validate placeholder retention with the chosen model; failure uses QT fallback rather than corrupting names. NER candidates are separate from confirmed user entries.
3. Store local drafts/checkpoints separately from validated Gemini edits. Cache identity includes source, book, model/tokenizer version, dictionaries and style. Do not cache an incomplete neural response as a completed chapter.
4. Add an opt-in QT draft → Gemini completion path using original source, paragraph IDs, relevant terms and the checked draft. Keep the direct Gemini path available and all provider cooldowns. Reuse Build 293's partial repair/checkpoint behavior.
5. A/B on real chapters with unchanged model/prompt/quality settings; measure final quality, actual tokens/calls, iPhone latency, memory, battery and behavior during 503/cancellation/navigation. A draft can increase input tokens and bias style; do not claim reduced load without measurements.

Research records outside the application checkout are in `/workspace/hbook-qt-ai-lab/`: `THIET-KE.md`, `DICT-QT.md`, `CONG-CU-VBOOK-GITHUB.md`, model-only probes and synthetic outputs. Those probes are not the complete Vbook QT AI engine or an iPhone benchmark.
