"""Prepare OASST1 conversation trees for SUBA training.

Only public dataset rows are used. Parent links retain multi-turn context.
Splitting by root conversation keeps branches from one conversation in one split.
No Burmaldep accounts, private messages, or production databases are accessed.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from datasets import load_dataset

DATASET_ID = "OpenAssistant/oasst1"
DATASET_REVISION = "main"
DATASET_LICENSE = "Apache-2.0"
DATASET_CARD = "https://huggingface.co/datasets/OpenAssistant/oasst1"


def stable_split(conversation_id: str, validation_percent: int) -> str:
    digest = hashlib.sha256(conversation_id.encode("utf-8")).digest()
    bucket = int.from_bytes(digest[:4], "big") % 100
    return "validation" if bucket < validation_percent else "train"


def conversation_for(message: dict, by_id: dict, max_messages: int) -> list[dict] | None:
    """Return a valid root-to-leaf user/assistant chain ending in an assistant."""
    chain = []
    current = message
    seen = set()
    while current and len(chain) < max_messages:
        message_id = current["message_id"]
        if message_id in seen:
            return None
        seen.add(message_id)
        chain.append(current)
        parent_id = current.get("parent_id")
        current = by_id.get(parent_id) if parent_id else None

    chain.reverse()
    while chain and chain[0]["role"] != "prompter":
        chain.pop(0)
    if not chain or chain[-1]["role"] != "assistant":
        return None
    if len(chain) < 2:
        return None

    for index, row in enumerate(chain):
        expected = "prompter" if index % 2 == 0 else "assistant"
        if row["role"] != expected:
            return None
    if len({row["lang"] for row in chain}) != 1:
        return None
    return chain


def root_conversation_id(message: dict, by_id: dict) -> str:
    """Find the true root ID even when rendered context is truncated."""
    current = message
    seen = set()
    while current.get("parent_id") in by_id:
        message_id = current["message_id"]
        if message_id in seen:
            break
        seen.add(message_id)
        current = by_id[current["parent_id"]]
    return current["message_id"]


def render_conversation(chain: list[dict]) -> str:
    chunks = []
    for row in chain:
        role = "USER" if row["role"] == "prompter" else "ASSISTANT"
        chunks.append(f"[{role}]" + chr(10) + row["text"].strip())
    return chr(10).join(chunks) + chr(10) + "[END]" + chr(10) * 2


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path("data/oasst1"))
    parser.add_argument("--languages", nargs="+", default=["ru", "en"])
    parser.add_argument("--validation-percent", type=int, default=5)
    parser.add_argument("--max-examples", type=int, default=0,
                        help="Optional deterministic limit for a pipeline test; 0 means all.")
    parser.add_argument("--max-context-messages", type=int, default=8)
    args = parser.parse_args()

    if not 1 <= args.validation_percent <= 20:
        raise ValueError("--validation-percent must be between 1 and 20.")
    if args.max_examples < 0 or args.max_context_messages < 2:
        raise ValueError("max-examples must be non-negative and max-context-messages at least 2.")
    args.out.mkdir(parents=True, exist_ok=True)

    print(f"Loading {DATASET_ID} (license declared by dataset card: {DATASET_LICENSE})")
    dataset = load_dataset(DATASET_ID, split="train")

    by_id = {}
    for row in dataset:
        if row.get("lang") not in args.languages or row.get("deleted") is True:
            continue
        message_id = row.get("message_id")
        message_text = (row.get("text") or "").strip()
        role = row.get("role")
        if message_id and message_text and role in {"prompter", "assistant"}:
            by_id[message_id] = {
                "message_id": message_id,
                "parent_id": row.get("parent_id"),
                "role": role,
                "text": message_text,
                "lang": row.get("lang"),
            }

    examples = []
    for row in by_id.values():
        if row["role"] != "assistant":
            continue
        chain = conversation_for(row, by_id, args.max_context_messages)
        if chain:
            conversation_id = root_conversation_id(row, by_id)
            examples.append((conversation_id, row["message_id"], row["lang"],
                             render_conversation(chain)))

    examples.sort(key=lambda item: (item[0], item[1]))
    if args.max_examples:
        if args.max_examples < 2:
            raise ValueError("--max-examples must be at least 2 to retain both data splits.")
        training_examples = [item for item in examples if stable_split(item[0], args.validation_percent) == "train"]
        validation_examples = [item for item in examples if stable_split(item[0], args.validation_percent) == "validation"]
        validation_limit = max(1, round(args.max_examples * args.validation_percent / 100))
        training_limit = args.max_examples - validation_limit
        examples = training_examples[:training_limit] + validation_examples[:validation_limit]
        examples.sort(key=lambda item: (item[0], item[1]))

    train_path = args.out / "train.txt"
    validation_path = args.out / "validation.txt"
    counts = {"train": 0, "validation": 0}
    languages = defaultdict(int)
    with train_path.open("w", encoding="utf-8") as train_file, validation_path.open(
        "w", encoding="utf-8"
    ) as validation_file:
        for conversation_id, _message_id, language, rendered in examples:
            split = stable_split(conversation_id, args.validation_percent)
            target = train_file if split == "train" else validation_file
            target.write(rendered)
            counts[split] += 1
            languages[language] += 1

    if counts["train"] == 0 or counts["validation"] == 0:
        raise RuntimeError(
            "The selected examples did not produce both splits. Increase --max-examples "
            "or check dataset access and language filters."
        )

    manifest = {
        "dataset": DATASET_ID,
        "dataset_revision": DATASET_REVISION,
        "dataset_card": DATASET_CARD,
        "declared_license": DATASET_LICENSE,
        "license_note": (
            "The dataset card declares Apache-2.0. Preserve this manifest and review "
            "the upstream dataset card/license before redistribution or release."
        ),
        "languages": dict(sorted(languages.items())),
        "examples": counts,
        "max_context_messages": args.max_context_messages,
        "validation_percent": args.validation_percent,
        "split_unit": "root_conversation",
        "prepared_at_utc": datetime.now(timezone.utc).isoformat(),
        "outputs": {"train": train_path.name, "validation": validation_path.name},
        "privacy": "No Burmaldep user/customer conversations or account data are used.",
        "format": "Parent-linked multi-turn user/assistant context with explicit role markers.",
    }
    (args.out / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + chr(10),
        encoding="utf-8",
    )
    print(json.dumps(manifest, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
