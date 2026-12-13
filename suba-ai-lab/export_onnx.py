"""Export a trained SUBA checkpoint to ONNX for browser-side inference."""
from __future__ import annotations

import argparse
from pathlib import Path

import torch
from torch import nn

from model import ModelConfig, SubaLanguageModel


class LogitsOnly(nn.Module):
    def __init__(self, model: SubaLanguageModel):
        super().__init__()
        self.model = model

    def forward(self, input_ids: torch.Tensor) -> torch.Tensor:
        logits, _ = self.model(input_ids)
        return logits


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--sample-length", type=int, default=16)
    args = parser.parse_args()

    device = torch.device("cpu")
    checkpoint = torch.load(args.checkpoint, map_location=device)
    config = ModelConfig(**checkpoint["config"])
    model = SubaLanguageModel(config)
    model.load_state_dict(checkpoint["model_state"])
    model.eval()

    if not 1 <= args.sample_length <= config.context_size:
        raise ValueError("sample-length must fit the model context")

    wrapper = LogitsOnly(model).eval()
    sample = torch.zeros((1, args.sample_length), dtype=torch.long)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(
        wrapper,
        sample,
        str(args.out),
        input_names=["input_ids"],
        output_names=["logits"],
        dynamic_axes={
            "input_ids": {0: "batch", 1: "sequence"},
            "logits": {0: "batch", 1: "sequence"},
        },
        opset_version=17,
        do_constant_folding=True,
    )
    print(f"exported={args.out}")
    print("The ONNX file contains model weights; tokenizer and browser sampler are separate.")


if __name__ == "__main__":
    main()
