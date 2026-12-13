# SUBA BURMALDEC AI model card

## Identity
- Project: SUBA BURMALDEC AI
- G1 display name: SUBA BURMALDEC AI G1
- V1 display name: SUBA BURMALDEC AI V1
- Maximum profile: postponed

## Design
Both profiles use the project's own decoder-only transformer implementation and are intended to be trained from random initialization. G1 prioritizes smaller memory use and faster local inference. V1 uses a larger parameter budget and context window.

## Intended use
General conversation, explanations, brainstorming, and basic programming help after adequate training and evaluation.

## Limitations
- The architecture is not equivalent to GPT-6 or another frontier model.
- Random weights do not contain language knowledge.
- Quality depends on licensed training data, compute, training duration, and instruction tuning.
- The current repository does not contain trained model weights.
- Browser inference has not yet been implemented or tested.

## Release status
**Experimental architecture only — not ready for user-facing conversations.**

Do not label either profile as complete until trained weights, evaluation reports, and browser-device tests are available.
