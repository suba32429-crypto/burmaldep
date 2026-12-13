# Training data format

The model is initialized randomly. Training data is therefore the main source of its language ability and factual knowledge.

## Requirements

- Use only text that the project has permission to use.
- Prefer public-domain, permissively licensed, or personally authored material.
- Keep source URLs, licenses, and attribution records outside the raw corpus.
- Remove private messages, personal identifiers, credentials, and sensitive personal data.
- Deduplicate repeated passages and remove low-quality spam.
- Build separate training and validation files. Never evaluate on text used for training.
- Include Russian and English if both languages are expected in the product.

## Plain-text conversation serialization

For conversational examples, keep turns explicit and consistent, for example:

```text
System: You are SUBA BURMALDEC AI G1. Be helpful, clear, and honest.
User: Explain what a browser is.
Assistant: A browser is an application used to open and interact with websites.
User: Give me a simple example.
Assistant: When you open a website in Edge or Chrome, you are using a browser.
```

Do not mix unrelated conversations into a single turn. Keep assistant answers grounded and avoid adding fabricated facts to increase corpus size.

## Data size warning

A few sample conversations are enough to test that the training loop runs, but not enough to create a useful assistant. A broadly useful language model generally needs a very large, carefully curated corpus and substantial compute. Report corpus token counts and validation results; never describe a tiny demo-trained checkpoint as intelligent or production-ready.
