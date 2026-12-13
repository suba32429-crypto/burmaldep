"""CPU smoke tests for the two SUBA model profiles."""
import unittest

import torch

from model import ModelConfig, SubaLanguageModel


class ModelSmokeTests(unittest.TestCase):
    def _check_profile(self, config: ModelConfig) -> None:
        model = SubaLanguageModel(config)
        batch = torch.randint(0, config.vocab_size, (2, 16))
        logits, loss = model(batch, batch)
        self.assertEqual(tuple(logits.shape), (2, 16, config.vocab_size))
        self.assertIsNotNone(loss)
        self.assertTrue(torch.isfinite(loss).item())
        loss.backward()
        generated = model.generate(batch[:1, :4], max_new_tokens=2, top_k=8)
        self.assertEqual(generated.shape[1], 6)

    def test_g1_profile_forward_and_generation(self) -> None:
        self._check_profile(
            ModelConfig(vocab_size=128, context_size=32, hidden_size=64, layers=2, heads=4)
        )

    def test_v1_profile_forward_and_generation(self) -> None:
        self._check_profile(
            ModelConfig(vocab_size=128, context_size=32, hidden_size=96, layers=2, heads=4)
        )


if __name__ == "__main__":
    unittest.main()
