# Resume translation when a repaired paragraph still contains Han

A single-paragraph retry could still contain a short Chinese word, while dozens
of neighboring paragraphs were already valid. Build334 discarded that failed
Vietnamese draft on the repair response and at checkpoint restore. The next
attempt therefore translated the entire failing paragraph again instead of
repairing just the remaining word. Repeated manual retries also kept accumulating
provider usage in the checkpoint, so the displayed total is not a count of one
fresh retry session.

The repair plan now retains bounded drafts for failed non-title paragraphs,
separately from accepted output. Checkpoints preserve these drafts; restoration
filters duplicate and foreign IDs and rechecks eligibility before requesting a
fragment translation. The request contains only leftover Han spans, short
Vietnamese/original context, and relevant existing dictionary entries. A successful
replacement still passes the full paragraph validator before entering results.
No Han is stripped, and accepted neighboring text is unchanged.

One fragment attempt is permitted per part in a processing pass. A failed or
incomplete fragment response uses the existing bounded paragraph fallback;
partial fragment progress does not reset that fallback counter. Provider network
and overload recovery retain their existing bounds and usage accounting. An
explicit new manual retry may try again; accumulated real usage is not reset.

The checkpoint signature remains compatible with Build334. Older checkpoints
without drafts keep accepted paragraphs and can gain a draft from the first
remaining-paragraph response. Stored chapter text and user translation settings,
model, prompts and dictionaries are unchanged by checkpoint handling.

Validation uses simulated provider replies, not a paid live Gemini request:

- 79-paragraph regression: keep 78 accepted paragraphs, repair the Han in ID13,
  and ignore duplicate native replies after completion.
- Serialize/restore: request only the remaining fragment and its bounded context;
  malformed checkpoint draft IDs do not become accepted text.
- Malformed fragment JSON and MAX_TOKENS: at most one fragment request followed
  by bounded paragraph fallback; all accepted text stays in the checkpoint.
- Partial fragment repair survives restart, with no reset of the paragraph retry
  counter and no publication of an incomplete chapter.
- Full JS suite: 158 pass, one Swift check skipped locally; macOS CI runs Swift.

The user's actual ID13 text is not yet available, so the specific Chinese phrase
in the screenshot has not been tested against live Gemini. The reproduced state
and recovery paths use the same 78-valid/one-failed shape.

## Build335 follow-up: expose the actual failure before another repair change

The user still reports ID13 failing on Build335, now at25 cumulative provider
calls /59114 tokens. The previous regression fix is insufficient for that text;
this update does not claim to resolve the unknown phrase or relax validation.

The local translation panel now offers “Xem đoạn chưa dịch xong” and an explicit
“Sao chép đoạn lỗi” action. It reads existing pending work, reports the failed
ID, Han spans and Unicode code points, failed draft, and locally available
source. New checkpoints retain bounded failed source paragraphs separately from
accepted output. Build335 checkpoints can show their existing failed drafts
immediately; cached online originals supply source without a network request.
Older checkpoints without that content explicitly report it unavailable.

The report excludes accepted paragraphs, prompts and credential metadata. Its
size is capped at30000 UTF-16 units and at8 failed IDs. Native clipboard writing
occurs only on the explicit copy action. Viewing or copying makes no Gemini or
chapter-fetch request. The API usage trace remains separate and now reopens from
the incomplete checkpoint rather than incorrectly displaying only a saved edit.
The validation error also names the Han span instead of hiding it behind a
generic message. Chapter storage, model, prompts and retry bounds are unchanged.

Local validation:162 tests,161 pass, one local Swift check skipped. New tests
cover zero-API diagnostics/copy for the78-valid/one-failed case, Build335
checkpoint compatibility, privacy of unrelated saved content, duplicate drafts,
size bounds, supplementary Han Unicode and copy-response correlation. No paid
Gemini test or actual-user ID13 validation has been performed.

## Actual chapter11 evidence and source-echo recovery

The Build336 report supplies the actual ID13 from 第11章 走出教堂安全区！
of 人在诡异，靠第四天灾登顶至高. Its failed draft exactly copies the
original: a quoted remark about the Wall Street elite followed by the player
nickname【路过的纯爱战神】and narration. This is an untranslated paragraph,
not a short Han span embedded in otherwise valid Vietnamese. The fragment
planner correctly rejects it for lacking a Vietnamese scaffold. The remaining
plain paragraph retry previously used the same protocol again, without progress.
The report does not establish why the provider copied the source.

A separate recovery now recognizes a failed draft equal to its source after
NFC/whitespace normalization and protected-code restoration. It is limited to
one non-title paragraph,1800 UTF-16 units, at least4 Han characters and at most8
coherent units. Balanced dialogue utterances and narrative sentences become
temporary JSON IDs in one request; Chinese commas do not split units, nor does
punctuation inside a bracketed nickname. Whole-paragraph source context keeps
meaning available. Translation style, story instructions and relevant existing
dictionary entries remain in the repair request. The target-language instruction
is explicit in Vietnamese and Chinese, including translation of Chinese account
names inside【】. No particular novel phrase or translated name is hardcoded in
production code, and no stored user prompt or dictionary is rewritten.

The resulting units must pass the existing paragraph validator before merging
under original ID13; the assembled paragraph is validated again. Missing,
foreign, duplicate, reordered IDs, changed/missing codes and remaining Han are
rejected. The78 accepted paragraphs are retained. This route runs once per part
in a processing pass, on a fresh failure or a compatible saved checkpoint.
Malformed/Chinese/token-limited recovery uses the remaining existing paragraph
fallback budget and cannot restart the same sentence recovery in that pass.
Saved model, reasoning choice and transport preference remain unchanged; the
bounded recovery uses Non-streaming without forcing the native fragment/Low mode.

Tests now include the exact user-supplied paragraph, fresh and resumed paths,
unchanged neighbors/settings, one-request success with simulated Vietnamese
output, duplicate replies, failure bounds, code integrity and nickname boundaries.
Local full suite:166 tests,165 pass, one local Swift check skipped. These tests
verify app control flow and validation; no paid/live Gemini request has been made,
so the selected model's translation quality and source-copy behavior still need
device confirmation.
