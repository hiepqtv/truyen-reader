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
