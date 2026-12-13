"""Prepare the openly licensed OpenAssistant OASST1 conversations for SUBA training.

Downloads the dataset through Hugging Face Datasets, keeps only selected languages,
removes deleted/empty rows, and creates deterministic train/validation text files.
It does not access Burmaldep accounts, messages, or production databases.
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


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path("data/oasst1"))
    parser.add_argument("--languages", nargs="+", default=["ru", "en"])
    parser.add_argument("--validation-percent", type=int, default=5)
    parser.add_argument("--max-examples", type=int, default=0,
                        help="Optional limit for a small pipeline test; 0 means all.")
    args = parser.parse_args()

    if not 1 <= args.validation_percent <= 20:
        raise ValueError("--validation-percent must be between 1 and 20.")
    args.out.mkdir(parents=True, exist_ok=True)

    print(f"Loading {DATASET_ID} (license declared by dataset card: {DATASET_LICENSE})")
    dataset = load_dataset(DATASET_ID, split="train")

    by_id = {}
    for row in dataset:
        if row.get("lang") not in args.languages:
            continue
        if row.get("deleted") is True:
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

    children = defaultdict(list)
    for row in by_id.values():
        children[row["parent_id"]].append(row)

    train_path = args.out / "train.txt"
    validation_path = args.out / "validation.txt"
    counts = {"train": 0, "validation": 0}
    languages = defaultdict(int)

    with train_path.open("w", encoding="utf-8") as train_file, \
         validation_path.open("w", encoding="utf-8") as validation_file:
        # Keep each human prompt + assistant reply as its own clean training example.
        for assistant in by_id.values():
            if assistant["role"] != "assistant":
                continue
            parent = by_id.get(assistant["parent_id"])
            if not parent or parent["role"] != "prompter":
                continue
            if parent["lang"] != assistant["lang"]:
                continue

            example_id = assistant["message_id"]
            split = stable_split(example_id, args.validation_percent)
            target = train_file if split == "train" else validation_file
            target.write(
                f"User: {parent['text']}\n"
                f"Assistant: {assistant['text']}\n\n"
            )
            counts[split] += 1
            languages[assistant["lang"]] += 1
            if args.max_examples and sum(counts.values()) >= args.max_examples:
                break

    if counts["train"] == 0 or counts["validation"] == 0:
        raise RuntimeError(
            "No usable examples were produced. Check dataset access, language filters, "
            "and validation percentage."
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
        "validation_percent": args.validation_percent,
        "prepared_at_utc": datetime.now(timezone.utc).isoformat(),
        "outputs": {
            "train": train_path.name,
            "validation": validation_path.name,
        },
        "privacy": "No Burmaldep user/customer conversations or account data are used.",
    }
    (args.out / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(manifest, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
