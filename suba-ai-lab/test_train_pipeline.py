"""Smoke tests for tokenizer, corpus encoding, and next-token batches."""
import tempfile
import unittest
from pathlib import Path

import torch

from train import batches, encode_corpus, train_tokenizer


class TrainingPipelineTests(unittest.TestCase):
    def test_tokenizer_and_batches_use_valid_token_ids(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            train_file = root / "train.txt"
            validation_file = root / "validation.txt"
            train_file.write_text(
                " ".join(f"word{i} value{i} пример{i}" for i in range(1800)),
                encoding="utf-8",
            )
            validation_file.write_text(
                " ".join(f"heldout{i} значение{i}" for i in range(1800)),
                encoding="utf-8",
            )
            tokenizer = train_tokenizer(train_file, root / "tokenizer.json", 512)
            train_ids = encode_corpus(train_file, tokenizer, "Training")
            validation_ids = encode_corpus(validation_file, tokenizer, "Validation")

            self.assertGreater(tokenizer.get_vocab_size(), 0)
            self.assertLess(int(train_ids.max()), tokenizer.get_vocab_size())
            self.assertLess(int(validation_ids.max()), tokenizer.get_vocab_size())

            x, y = batches(train_ids, batch_size=2, context=32, device=torch.device("cpu"))
            self.assertEqual(tuple(x.shape), (2, 32))
            self.assertEqual(tuple(y.shape), (2, 32))
            self.assertTrue(torch.equal(x[:, 1:], y[:, :-1]))


if __name__ == "__main__":
    unittest.main()
