# SUBA BURMALDEC AI — research workspace

This directory is an isolated research project. It does not modify the Burmaldep game or its existing AI.

## Product names

- **SUBA BURMALDEC AI G1** — Мощность: 30 млн параметров.
- **SUBA BURMALDEC AI V1** — Мощность: 107 млн параметров.
- The maximum/powerful profile is explicitly postponed.

## Actual goal

Build an independently trained conversational language model and a browser inference client. The model should learn to understand prompts, keep conversational context, explain ideas, and answer in natural language.

This is not a GPT-6 clone and must not be marketed as one. The target is to develop our own useful assistant, improving it through training, evaluation, and user testing.

## Important engineering reality

A capable language model requires a tokenizer, transformer architecture, a large rights-cleared corpus, significant compute, evaluation, instruction tuning, and a browser inference runtime. A chat interface or random transformer weights do not create a capable assistant.

A 60–90 minute coding session can establish the project and its training pipeline; it cannot train a model with frontier-level knowledge or reasoning from random weights. Until trained weights and evaluation results exist, the app must clearly report that the model is not ready rather than inventing answers.

## Constraints

- No paid model API calls.
- No required local app installation for end users.
- Browser-side inference is the target; model weights may be downloaded and cached by the browser.
- Do not use the Burmaldep game database or alter game mechanics.
- No hidden usage of Qwen or another pretrained model as the new model's brain.
- Keep G1 and V1 separate.
- Keep the maximum profile out of scope until explicitly requested.
- Do not use Burmaldep customer conversations or private messages as training data.

## Data preparation

The initial public conversational-data pipeline uses OpenAssistant OASST1. It defaults to Russian and English, follows parent links to retain multi-turn context, and writes separate training and validation files. Splitting is done by the root conversation ID so branches from the same conversation cannot land in both sets. A manifest records the dataset source, declared license, counts, and privacy boundary.

The OASST1 dataset card declares Apache-2.0. Review the upstream dataset card and license again before redistribution or commercial release. OASST1 is a starting conversational dataset, not a sufficiently large general pretraining corpus for a capable model.

From `suba-ai-lab/`, prepare the dataset with:

```bash
python prepare_oasst1.py --out data/oasst1 --languages ru en
```

This downloads the public dataset through Hugging Face Datasets. The generated data is not committed to this repository.

## Training

The trainer fits its tokenizer on the training file only, uses the separate validation file for periodic loss/perplexity checks, saves latest and best-validation checkpoints, and supports resuming. The vocabulary size is taken from the actual tokenizer output. A shorter context can be selected on limited-memory hardware.

Example G1 run:

```bash
python train.py --profile g1 --corpus data/oasst1/train.txt --validation-corpus data/oasst1/validation.txt --out artifacts/g1 --steps 10000
```

Example V1 run with a reduced context to lower memory use:

```bash
python train.py --profile v1 --corpus data/oasst1/train.txt --validation-corpus data/oasst1/validation.txt --out artifacts/v1 --context-length 1024 --steps 10000
```

Run the held-out evaluator after training:

```bash
python evaluate.py --checkpoint artifacts/g1/g1-best.pt --corpus data/oasst1/validation.txt --tokenizer artifacts/g1/g1-tokenizer.json
```

These commands are pipeline examples, not evidence that training has already happened. OASST1 alone is not expected to produce a capable general assistant from random initialization.

## Tests

```bash
python -m pip install -r requirements.txt
python -m unittest -v test_model.py test_preprocessing.py test_train_pipeline.py
```

GitHub Actions runs syntax compilation and these CPU smoke tests on the isolated research branch. A missing workflow run must not be reported as a passing test.

## Test isolation and game-source protection

The G1/V1 training and benchmark workflows use sparse checkout and place only `suba-ai-lab/` on the runner. The Burmaldep game source, frontend, API routes, and game assets are not checked out into the test workspace. Checkout credentials are not persisted. Workflow token permissions are limited to read-only contents and Actions artifact access.

The benchmark is a local Python process that receives only the model checkpoint and tokenizer paths. It has no game-code integration, no game database connection, no browser automation, and no external model/API tools. It writes only benchmark reports. Artifact upload steps explicitly include only model checkpoints, tokenizer/metadata, ONNX model, and benchmark reports. Do not add broad workspace uploads such as `.`, `**/*`, or the whole repository to these workflows.

## Dialogue, reasoning, and language benchmark

Run the new 18-case benchmark against each model checkpoint. It covers multi-turn context, follow-up instructions, ambiguity, arithmetic/pattern reasoning, deduction, uncertainty, and Russian, English, and Finnish prompts. The script saves raw generations as JSON and a Markdown checklist for human review; it deliberately does not invent an automatic quality score for open-ended answers.

Example for G1:

```bash
python benchmark_conversations.py --checkpoint artifacts/g1/g1-best.pt --tokenizer artifacts/g1/g1-tokenizer.json --output benchmark-results/g1
```

Example for V1:

```bash
python benchmark_conversations.py --checkpoint artifacts/v1/v1-best.pt --tokenizer artifacts/v1/v1-tokenizer.json --output benchmark-results/v1
```

Compare both reports using the same prompts and seed. Mark each checklist item as passed or failed only after reading the generated answer. A model passes the conversation beta gate only after it produces coherent answers across the dialogue cases, solves the reasoning cases accurately, follows the requested language, and does not fabricate information when context is missing. This benchmark is an initial quality gate, not proof of broad language proficiency.

## Current status

The repository contains the original decoder-only transformer architecture, G1/V1 profiles, tokenizer/training code, held-out evaluator, multi-turn OASST1 preparation, and automated smoke-test definitions. G1 training ran and produced an experimental checkpoint, but its latest ONNX export failed because the workflow did not install `onnxscript`; the checkpoint was therefore not published as a complete browser artifact. The training job for V1 is still running. Existing automated tests are architecture/training smoke tests only: they check forward pass and token generation, not whether answers are coherent or logically correct. No end-to-end browser conversation test has passed, and neither model is ready to advertise as a working conversational beta. The workflows now install the missing ONNX export dependency; once they finish, the next gate is exporting both models, then running real Russian/English conversation and reasoning evaluations before public beta.
