"""Train SUBA BURMALDEC AI from random initialization.

Training and validation corpora are kept separate. The tokenizer is fitted only
on the training corpus to avoid validation leakage. This is an experimental
small-model training pipeline, not a claim of GPT-level capability.
"""
from __future__ import annotations

import argparse
import json
import math
from dataclasses import replace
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


def encode_corpus(path: Path, tokenizer: Tokenizer, label: str) -> torch.Tensor:
    if not path.is_file():
        raise FileNotFoundError(f"{label} corpus not found: {path}")
    ids = tokenizer.encode(path.read_text(encoding="utf-8")).ids
    if len(ids) < 1000:
        raise ValueError(f"{label} corpus is too small: only {len(ids)} tokens.")
    return torch.tensor(ids, dtype=torch.long)


def batches(tokens: torch.Tensor, batch_size: int, context: int, device: torch.device):
    max_start = len(tokens) - context - 1
    if max_start <= 0:
        raise ValueError(
            f"Corpus has {len(tokens)} tokens; needs more than {context + 1} "
            "for the selected context window."
        )
    starts = torch.randint(0, max_start, (batch_size,))
    x = torch.stack([tokens[i : i + context] for i in starts.tolist()])
    y = torch.stack([tokens[i + 1 : i + context + 1] for i in starts.tolist()])
    return x.to(device), y.to(device)


@torch.no_grad()
def evaluate(model, tokens, batch_size, context, device, batches_count=20):
    model.eval()
    values = []
    for _ in range(batches_count):
        x, y = batches(tokens, batch_size, context, device)
        _, loss = model(x, y)
        values.append(float(loss.item()))
    model.train()
    mean_loss = sum(values) / len(values)
    return mean_loss, math.exp(min(mean_loss, 20.0))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--profile", choices=PROFILES, required=True)
    parser.add_argument("--corpus", type=Path, required=True, help="Training text file")
    parser.add_argument(
        "--validation-corpus", type=Path,
        help="Held-out text file; defaults to validation.txt beside --corpus",
    )
    parser.add_argument("--out", type=Path, default=Path("artifacts"))
    parser.add_argument("--steps", type=int, default=10000, help="Total target step, including resumed steps")
    parser.add_argument("--batch-size", type=int, default=None)
    parser.add_argument("--context-length", type=int, help="Optional shorter context for limited-memory hardware")
    parser.add_argument("--learning-rate", type=float, default=3e-4)
    parser.add_argument("--save-every", type=int, default=500)
    parser.add_argument("--eval-every", type=int, default=100)
    parser.add_argument("--eval-batches", type=int, default=20)
    parser.add_argument("--resume", type=Path, help="Resume from a saved checkpoint")
    args = parser.parse_args()

    args.batch_size = args.batch_size or (1 if args.profile == "v1" else 2)
    if min(args.steps, args.batch_size, args.save_every, args.eval_every, args.eval_batches) < 1:
        raise ValueError("steps, batch-size, save-every, eval-every and eval-batches must be positive")
    if not args.corpus.is_file():
        raise FileNotFoundError(args.corpus)

    validation_path = args.validation_corpus or (args.corpus.parent / "validation.txt")
    if not validation_path.is_file():
        raise FileNotFoundError(
            f"Validation corpus not found: {validation_path}. "
            "Use a separate held-out file; do not validate on training text."
        )

    args.out.mkdir(parents=True, exist_ok=True)
    base_config = PROFILES[args.profile]
    tokenizer_path = args.out / f"{args.profile}-tokenizer.json"
    if args.resume:
        if not tokenizer_path.is_file():
            raise FileNotFoundError(f"Tokenizer not found for resume: {tokenizer_path}")
        tokenizer = Tokenizer.from_file(str(tokenizer_path))
    else:
        tokenizer = train_tokenizer(args.corpus, tokenizer_path, base_config.vocab_size)

    actual_vocab_size = tokenizer.get_vocab_size()
    context_size = args.context_length or base_config.context_size
    if context_size < 32 or context_size > base_config.context_size:
        raise ValueError(f"context-length must be between 32 and {base_config.context_size}")
    config = replace(base_config, vocab_size=actual_vocab_size, context_size=context_size)
    train_ids = encode_corpus(args.corpus, tokenizer, "Training")
    validation_ids = encode_corpus(validation_path, tokenizer, "Validation")
    if max(train_ids.max().item(), validation_ids.max().item()) >= config.vocab_size:
        raise ValueError("Tokenizer produced an ID outside the configured vocabulary.")

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = SubaLanguageModel(config).to(device)
    optimizer = torch.optim.AdamW(
        model.parameters(), lr=args.learning_rate, betas=(0.9, 0.95), weight_decay=0.1
    )
    start_step = 0
    best_validation = float("inf")
    if args.resume:
        checkpoint = torch.load(args.resume, map_location=device)
        if checkpoint.get("profile") != args.profile:
            raise ValueError("Checkpoint profile does not match --profile.")
        if checkpoint.get("config") != config.__dict__:
            raise ValueError("Checkpoint config/tokenizer does not match current training files.")
        model.load_state_dict(checkpoint["model_state"])
        if "optimizer_state" in checkpoint:
            optimizer.load_state_dict(checkpoint["optimizer_state"])
        start_step = int(checkpoint.get("step", 0))
        best_validation = float(checkpoint.get("best_validation_loss", float("inf")))

    print(
        f"Profile={args.profile} parameters={model.parameter_count():,} device={device} "
        f"vocab={config.vocab_size} train_tokens={len(train_ids):,} "
        f"validation_tokens={len(validation_ids):,} starting_step={start_step}"
    )
    if start_step >= args.steps:
        raise ValueError(f"Checkpoint is already at step {start_step}; --steps must be greater.")

    model.train()
    for step in range(start_step + 1, args.steps + 1):
        x, y = batches(train_ids, args.batch_size, config.context_size, device)
        _, loss = model(x, y)
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()

        if step == 1 or step % 50 == 0:
            print(f"step={step} train_loss={loss.item():.4f}")

        validation_loss = None
        if step % args.eval_every == 0 or step == args.steps:
            validation_loss, perplexity = evaluate(
                model, validation_ids, args.batch_size, config.context_size,
                device, args.eval_batches,
            )
            print(f"step={step} validation_loss={validation_loss:.4f} perplexity={perplexity:.2f}")
            if validation_loss < best_validation:
                best_validation = validation_loss
                best_checkpoint = {
                    "profile": args.profile,
                    "config": config.__dict__,
                    "model_state": model.state_dict(),
                    "optimizer_state": optimizer.state_dict(),
                    "step": step,
                    "train_loss": float(loss.item()),
                    "best_validation_loss": best_validation,
                }
                best_path = args.out / f"{args.profile}-best.pt"
                torch.save(best_checkpoint, best_path)
                print(f"new_best_validation={best_validation:.4f} saved={best_path}")

        if step % args.save_every == 0 or step == args.steps:
            checkpoint = {
                "profile": args.profile,
                "config": config.__dict__,
                "model_state": model.state_dict(),
                "optimizer_state": optimizer.state_dict(),
                "step": step,
                "train_loss": float(loss.item()),
                "best_validation_loss": best_validation,
            }
            path = args.out / f"{args.profile}-step-{step}.pt"
            torch.save(checkpoint, path)
            torch.save(checkpoint, args.out / f"{args.profile}-latest.pt")
            print(f"saved={path}")

    
    metadata = {
        "profile": args.profile,
        "parameter_count": model.parameter_count(),
        "trained_from_random_initialization": True,
        "training_corpus": args.corpus.name,
        "validation_corpus": validation_path.name,
        "training_steps": args.steps,
        "best_validation_loss": best_validation,
        "device": str(device),
        "tokenizer": tokenizer_path.name,
        "status": "experimental_checkpoint",
        "warning": "A lower validation loss does not by itself establish useful conversational ability.",
    }
    (args.out / f"{args.profile}-metadata.json").write_text(
        json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
