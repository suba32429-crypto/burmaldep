"""Prepare OASST1 conversation trees for SUBA training.

Only public dataset rows are used. The script follows parent links to retain
multi-turn context, then writes independent train/validation text examples.
It never reads Burmaldep accounts, private messages, or production databases.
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


def stable_split(message_id: str, validation_percent: int) -> str:
    digest = hashlib.sha256(message_id.encode("utf-8")).digest()
    bucket = int.from_bytes(digest[:4], "big") % 100
    return "validation" if bucket < validation_percent else "train"


def conversation_for(message: dict, by_id: dict, max_turns: int) -> list[dict] | None:
    """Return root-to-leaf context for one assistant message, if valid."""
    chain = []
    current = message
    seen = set()
    while current:
        message_id = current["message_id"]
        if message_id in seen:
            return None
        seen.add(message_id)
        chain.append(current)
        if len(chain) > max_turns:
            break
        parent_id = current.get("parent_id")
        current = by_id.get(parent_id) if parent_id else None

    chain.reverse()
    if not chain or chain[-1]["role"] != "assistant":
        return None
    if not any(row["role"] == "prompter" for row in chain):
        return None

    # Drop a partial leading assistant fragment; keep only valid user/assistant turns.
    while chain and chain[0]["role"] != "prompter":
        chain.pop(0)
    if not chain:
        return None
    for index, row in enumerate(chain):
        expected = "prompter" if index % 2 == 0 else "assistant"
        if row["role"] != expected:
            return None
    return chain


def render_conversation(chain: list[dict]) -> str:
    chunks = []
    for row in chain:
        role = "USER" if row["role"] == "prompter" else "ASSISTANT"
        chunks.append(f"[{role}]\n{row['text'].strip()}")
    return "\n".join(chunks) + "\n[END]\n\n"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path("data/oasst1"))
    parser.add_argument("--languages", nargs="+", default=["ru", "en"])
    parser.add_argument("--validation-percent", type=int, default=5)
    parser.add_argument(
        "--max-examples", type=int, default=0,
        help="Optional deterministic limit for a pipeline test; 0 means all.",
    )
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
        text = (row.get("text") or "").strip()
        role = row.get("role")
        if message_id and text and role in {"prompter", "assistant"}:
            by_id[message_id] = {
                "message_id": message_id,
                "parent_id": row.get("parent_id"),
                "role": role,
                "text": text,
                "lang": row.get("lang"),
            }

    examples = []
    for row in by_id.values():
        if row["role"] != "assistant":
            continue
        chain = conversation_for(row, by_id, args.max_context_messages)
        if not chain:
            continue
        if len({item["lang"] for item in chain}) != 1:
            continue
        examples.append((row["message_id"], row["lang"], render_conversation(chain)))

    examples.sort(key=lambda item: item[0])
    if args.max_examples:
        examples = examples[:args.max_examples]

    train_path = args.out / "train.txt"
    validation_path = args.out / "validation.txt"
    counts = {"train": 0, "validation": 0}
    languages = defaultdict(int)
    with train_path.open("w", encoding="utf-8") as train_file, \\
         validation_path.open("w", encoding="utf-8") as validation_file:
        for message_id, language, rendered in examples:
            split = stable_split(message_id, args.validation_percent)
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
        "prepared_at_utc": datetime.now(timezone.utc).isoformat(),
        "outputs": {"train": train_path.name, "validation": validation_path.name},
        "privacy": "No Burmaldep user/customer conversations or account data are used.",
        "format": "Parent-linked multi-turn user/assistant context with explicit role markers.",
    }
    (args.out / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(manifest, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
