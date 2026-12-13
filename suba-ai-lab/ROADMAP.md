# Development plan

## Phase 1 — architecture and reproducibility
- [x] Isolated research branch and workspace.
- [x] Separate G1 and V1 model profiles.
- [x] Original decoder-only transformer implementation.
- [x] From-scratch next-token training pipeline with held-out validation, best/latest checkpoints, and resume support.
- [ ] Execute the GitHub Actions smoke-test workflow and resolve any failures.
- [ ] Measure exact parameter counts, memory use, and tokens/second.

## Phase 2 — data and training
- [x] Select an initial rights-cleared conversational dataset (OASST1); a larger general pretraining corpus is still needed.
- [x] Filter OASST1 and split by root conversation into train/validation files.
- [ ] Run the full preparation job and inspect counts, duplicates, and sample quality.
- [x] Add deterministic tokenizer training from the training split only; save tokenizer with checkpoints.
- [ ] Train SUBA BURMALDEC AI G1 and measure validation loss and sample quality.
- [ ] Train SUBA BURMALDEC AI V1 only after G1's pipeline is stable.
- [ ] Record checkpoints, configuration, and evaluation results.

## Phase 3 — instruction tuning and evaluation
- [ ] Build high-quality conversational instruction examples.
- [ ] Tune turn-taking, context retention, factual calibration, and refusal behavior.
- [ ] Create a fixed Russian/English test set.
- [ ] Compare G1 and V1 on identical prompts.
- [ ] Reject releases that hallucinate capabilities or fail basic conversation tests.

## Phase 4 — browser runtime
- [x] Add an ONNX export script for trained checkpoints (export still needs a local dependency/runtime test).
- [ ] Implement local browser inference and model caching.
- [ ] Add progress, cancellation, memory checks, and low-resource fallbacks.
- [ ] Test on desktop and mobile devices.
- [ ] Keep all model execution local; do not call paid model APIs.

## Release gate

Neither SUBA BURMALDEC AI G1 nor SUBA BURMALDEC AI V1 is considered ready until there are trained weights, reproducible evaluation results, and a browser test on real hardware. A randomly initialized transformer is not a conversational assistant.
