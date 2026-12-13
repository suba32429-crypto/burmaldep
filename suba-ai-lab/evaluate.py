"""Evaluate a trained SUBA checkpoint on a held-out text corpus."""
from __future__ import annotations

import argparse
import math
from pathlib import Path

import torch
from tokenizers import Tokenizer

from model import ModelConfig, SubaLanguageModel


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--corpus", type=Path, required=True)
    parser.add_argument("--tokenizer", type=Path, required=True)
    parser.add_argument("--batches", type=int, default=50)
    parser.add_argument("--batch-size", type=int, default=2)
    parser.add_argument("--prompt", default="Привет! Расскажи, что ты умеешь.")
    parser.add_argument("--new-tokens", type=int, default=120)
    args = parser.parse_args()

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    checkpoint = torch.load(args.checkpoint, map_location=device)
    config = ModelConfig(**checkpoint["config"])
    tokenizer = Tokenizer.from_file(str(args.tokenizer))
    model = SubaLanguageModel(config).to(device)
    model.load_state_dict(checkpoint["model_state"])
    model.eval()

    validation_text = args.corpus.read_text(encoding="utf-8")
    validation_ids = torch.tensor(tokenizer.encode(validation_text).ids, dtype=torch.long)
    if len(validation_ids) <= config.context_size + 1:
        raise ValueError("Validation corpus is too short for this model context.")

    losses = []
    with torch.no_grad():
        for _ in range(args.batches):
            starts = torch.randint(
                0, len(validation_ids) - config.context_size - 1, (args.batch_size,)
            )
            x = torch.stack(
                [validation_ids[i : i + config.context_size] for i in starts.tolist()]
            ).to(device)
            y = torch.stack(
                [validation_ids[i + 1 : i + config.context_size + 1] for i in starts.tolist()]
            ).to(device)
            _, loss = model(x, y)
            losses.append(float(loss.item()))

    mean_loss = sum(losses) / len(losses)
    perplexity = math.exp(min(mean_loss, 20.0))
    print(f"validation_loss={mean_loss:.4f}")
    print(f"perplexity={perplexity:.2f}")

    prompt_ids = tokenizer.encode(args.prompt).ids
    input_ids = torch.tensor([prompt_ids], dtype=torch.long, device=device)
    generated = model.generate(input_ids, max_new_tokens=args.new_tokens)
    output = tokenizer.decode(generated[0].tolist())
    print("\n--- SAMPLE ---\n" + output)


if __name__ == "__main__":
    main()
