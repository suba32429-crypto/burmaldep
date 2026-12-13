"""Train SUBA BURMALDEC AI from random initialization.

Input: a UTF-8 text corpus supplied by the project owner. No pretrained model
weights or paid inference API are used. Training quality depends on corpus size,
rights, cleanliness, and available compute.
"""
from __future__ import annotations

import argparse
import json
import math
import os
from pathlib import Path

import torch
from tokenizers import Tokenizer, models, pre_tokenizers, trainers, decoders

from model import ModelConfig, SubaLanguageModel


PROFILES = {
    "g1": ModelConfig(vocab_size=8192, context_size=1024, hidden_size=512, layers=8, heads=8),
    "v1": ModelConfig(vocab_size=8192, context_size=2048, hidden_size=768, layers=14, heads=12),
}


def train_tokenizer(corpus: Path, output: Path, vocab_size: int) -> Tokenizer:
    tokenizer = Tokenizer(models.BPE(unk_token="[UNK]"))
    tokenizer.pre_tokenizer = pre_tokenizers.ByteLevel(add_prefix_space=False)
    tokenizer.decoder = decoders.ByteLevel()
    trainer = trainers.BpeTrainer(
        vocab_size=vocab_size,
        min_frequency=2,
        special_tokens=["[PAD]", "[UNK]", "[BOS]", "[EOS]", "[USER]", "[ASSISTANT]", "[SYSTEM]"],
        initial_alphabet=pre_tokenizers.ByteLevel.alphabet(),
    )
    tokenizer.train([str(corpus)], trainer)
    tokenizer.save(str(output))
    return tokenizer


def load_token_ids(corpus: Path, tokenizer: Tokenizer) -> torch.Tensor:
    text = corpus.read_text(encoding="utf-8")
    encoded = tokenizer.encode(text).ids
    if len(encoded) < 1000:
        raise ValueError(
            "The training corpus is too small for a useful language model. "
            "Provide a much larger, rights-cleared text corpus."
        )
    return torch.tensor(encoded, dtype=torch.long)


def batches(tokens: torch.Tensor, batch_size: int, context: int, device: torch.device):
    max_start = len(tokens) - context - 1
    if max_start <= 0:
        raise ValueError("Corpus is shorter than the selected context window.")
    starts = torch.randint(0, max_start, (batch_size,))
    x = torch.stack([tokens[i : i + context] for i in starts.tolist()])
    y = torch.stack([tokens[i + 1 : i + context + 1] for i in starts.tolist()])
    return x.to(device), y.to(device)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--profile", choices=PROFILES, required=True)
    parser.add_argument("--corpus", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=Path("artifacts"))
    parser.add_argument("--steps", type=int, default=10000)
    parser.add_argument("--batch-size", type=int, default=4)
    parser.add_argument("--learning-rate", type=float, default=3e-4)
    parser.add_argument("--save-every", type=int, default=500)
    parser.add_argument("--resume", type=Path, help="Resume from a saved checkpoint")
    args = parser.parse_args()

    if args.steps < 1 or args.batch_size < 1:
        raise ValueError("steps and batch-size must be positive")
    if not args.corpus.is_file():
        raise FileNotFoundError(args.corpus)

    args.out.mkdir(parents=True, exist_ok=True)
    config = PROFILES[args.profile]
    tokenizer_path = args.out / f"{args.profile}-tokenizer.json"
    if args.resume:
        if not tokenizer_path.is_file():
            raise FileNotFoundError(
                f"Tokenizer not found for resume: {tokenizer_path}"
            )
        tokenizer = Tokenizer.from_file(str(tokenizer_path))
    else:
        tokenizer = train_tokenizer(args.corpus, tokenizer_path, config.vocab_size)
    token_ids = load_token_ids(args.corpus, tokenizer)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = SubaLanguageModel(config).to(device)
    optimizer = torch.optim.AdamW(
        model.parameters(), lr=args.learning_rate, betas=(0.9, 0.95), weight_decay=0.1
    )
    start_step = 0
    if args.resume:
        checkpoint = torch.load(args.resume, map_location=device)
        if checkpoint.get("profile") != args.profile:
            raise ValueError("Checkpoint profile does not match --profile.")
        model.load_state_dict(checkpoint["model_state"])
        if "optimizer_state" in checkpoint:
            optimizer.load_state_dict(checkpoint["optimizer_state"])
        start_step = int(checkpoint.get("step", 0))
    print(
        f"Profile={args.profile} parameters={model.parameter_count():,} "
        f"device={device} corpus_tokens={len(token_ids):,} "
        f"starting_step={start_step}"
    )

    model.train()
    for step in range(start_step + 1, args.steps + 1):
        x, y = batches(token_ids, args.batch_size, config.context_size, device)
        _, loss = model(x, y)
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()

        if step == 1 or step % 50 == 0:
            print(f"step={step} loss={loss.item():.4f}")

        if step % args.save_every == 0 or step == args.steps:
            checkpoint = {
                "profile": args.profile,
                "config": config.__dict__,
                "model_state": model.state_dict(),
                "optimizer_state": optimizer.state_dict(),
                "step": step,
                "loss": float(loss.item()),
            }
            path = args.out / f"{args.profile}-step-{step}.pt"
            torch.save(checkpoint, path)
            print(f"saved={path}")

    metadata = {
        "profile": args.profile,
        "parameter_count": model.parameter_count(),
        "trained_from_random_initialization": True,
        "corpus_file": args.corpus.name,
        "training_steps": args.steps,
        "device": str(device),
        "tokenizer": tokenizer_path.name,
        "status": "experimental_checkpoint",
    }
    (args.out / f"{args.profile}-metadata.json").write_text(
        json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8"
    )


if __name__ == "__main__":
    main()
