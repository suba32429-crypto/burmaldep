# SUBA BURMALDEC AI — research workspace

This directory is an isolated research project. It does not modify the Burmaldep game or its existing AI.

## Product names

- **SUBA BURMALDEC AI G1** — lightweight model profile.
- **SUBA BURMALDEC V1** — standard model profile.
- The maximum/powerful profile is explicitly postponed.

## Actual goal

Build an independently trained conversational language model and a browser inference client. The model should learn to understand prompts, keep conversational context, explain ideas, and answer in natural language. The two versions will share the tokenizer and model family but use different parameter budgets and context limits.

This is not a GPT-6 clone and must not be marketed as one. The target is to develop our own useful assistant, improving it through training, evaluation, and user testing.

## Important engineering reality

A capable language model cannot be created by writing a chat interface or a few prompt rules. It requires:
1. A tokenizer and transformer architecture.
2. A large, legally usable training corpus.
3. Significant compute for pretraining and evaluation.
4. Iterative instruction tuning and safety testing.
5. A browser inference runtime and optimized model weights.

A 60–90 minute coding session can establish the project, implement and test an initial architecture, and create a training/evaluation pipeline. It cannot train a model with GPT-level knowledge or reasoning from random weights. Until real trained weights exist, the app must clearly report that the model is not ready rather than inventing answers.

## Constraints

- No paid model API calls.
- No required local app installation for end users.
- Browser-side inference is the target; model weights may be downloaded and cached by the browser.
- Do not use the Burmaldep game database or alter game mechanics.
- No hidden usage of the existing Qwen model as the new model's brain.
- Keep the G1 and V1 model profiles separate.
- Keep the maximum profile out of scope until explicitly requested.

## Current status

Research workspace is isolated on branch `suba-ai-research`. The original transformer architecture, G1/V1 configurations, from-scratch training script, validation/sample evaluator, and architecture smoke tests are in place. A local forward/backward smoke check on reduced test configurations passed.

An initial licensed-data preparation pipeline has now been added for OpenAssistant OASST1 (`prepare_oasst1.py`). It defaults to Russian and English, creates separate train/validation text files, and writes a source/license manifest. The dataset card declares Apache-2.0; review the upstream card and license again before redistribution or commercial release. No Burmaldep customer conversations or account data are used.

No dataset has yet been downloaded into the repository and no model weights have been trained. Neither G1 nor V1 is ready for real conversation. Next steps are to run the preparation script in a suitable training environment, inspect the resulting counts and samples, then train and evaluate G1 before starting V1.
