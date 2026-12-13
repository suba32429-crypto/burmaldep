# Development plan

## Phase 1 — architecture and reproducibility
- [x] Isolated research branch and workspace.
- [x] Separate G1 and V1 model profiles.
- [x] Original decoder-only transformer implementation.
- [x] From-scratch next-token training pipeline.
- [ ] Run CPU/GPU smoke tests in a Python environment with PyTorch.
- [ ] Measure exact parameter counts, memory use, and tokens/second.

## Phase 2 — data and training
- [ ] Select a rights-cleared multilingual corpus.
- [ ] Deduplicate, filter, and split training/validation data.
- [ ] Establish a reproducible tokenizer.
- [ ] Train G1 and measure validation loss and sample quality.
- [ ] Train V1 only after G1's pipeline is stable.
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

Neither G1 nor V1 is considered ready until there are trained weights, reproducible evaluation results, and a browser test on real hardware. A randomly initialized transformer is not a conversational assistant.
