# Approved initial training source

## OpenAssistant OASST1

- Dataset: [OpenAssistant/oasst1](https://huggingface.co/datasets/OpenAssistant/oasst1)
- Dataset card: https://huggingface.co/datasets/OpenAssistant/oasst1
- Declared license on the dataset card: Apache-2.0
- Contents: human-generated assistant conversations in 35 languages, including Russian and English.
- Intended initial use: conversational examples for SUBA BURMALDEC AI G1 and V1.
- Preparation script: \`prepare_oasst1.py\`

The preparation script downloads this public dataset, keeps Russian and English by default,
skips rows marked deleted, and creates a deterministic training/validation split. It also
writes a manifest recording the source, declared license, languages, and example counts.

## Rules

1. Use only datasets whose source page clearly states a license that permits the intended use.
2. Keep the dataset card, license, source URL, and revision in a manifest.
3. Do not scrape private sites, private chats, customer messages, or Burmaldep account data.
4. Do not add a dataset just because it is publicly downloadable; verify its license first.
5. Review the upstream license and dataset card again before redistributing trained weights
   or publishing a commercial product. Dataset licensing and the rights to individual
   contributions can require separate review.
6. This is a starting conversational dataset, not enough by itself to pretrain a capable
   general-purpose language model from random initialization.

## Reproducible preparation

From \`suba-ai-lab\`:

\`\`\`bash
pip install -r requirements.txt
python prepare_oasst1.py --out data/oasst1 --languages ru en
\`\`\`

The generated \`data/oasst1/train.txt\` is the input to \`train.py\`; use
\`data/oasst1/validation.txt\` with \`evaluate.py\`.
