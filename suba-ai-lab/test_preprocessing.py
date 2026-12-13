"""Unit tests for OASST1 tree formatting and split isolation."""
import unittest

from prepare_oasst1 import conversation_for, render_conversation, root_conversation_id, stable_split


class DatasetPreparationTests(unittest.TestCase):
    def setUp(self):
        self.rows = {
            "root": {
                "message_id": "root", "parent_id": None, "role": "prompter",
                "text": "Привет", "lang": "ru",
            },
            "answer": {
                "message_id": "answer", "parent_id": "root", "role": "assistant",
                "text": "Здравствуйте", "lang": "ru",
            },
            "followup": {
                "message_id": "followup", "parent_id": "answer", "role": "prompter",
                "text": "Как дела?", "lang": "ru",
            },
            "reply": {
                "message_id": "reply", "parent_id": "followup", "role": "assistant",
                "text": "Хорошо", "lang": "ru",
            },
        }

    def test_keeps_multi_turn_parent_context(self):
        chain = conversation_for(self.rows["reply"], self.rows, 8)
        self.assertEqual([row["message_id"] for row in chain],
                         ["root", "answer", "followup", "reply"])
        rendered = render_conversation(chain)
        self.assertIn("[USER]", rendered)
        self.assertIn("[ASSISTANT]", rendered)
        self.assertIn("Как дела?", rendered)
        self.assertTrue(rendered.endswith("[END]" + chr(10) * 2))

    def test_branches_resolve_to_same_root_split_key(self):
        root_for_first = root_conversation_id(self.rows["answer"], self.rows)
        root_for_second = root_conversation_id(self.rows["reply"], self.rows)
        self.assertEqual(root_for_first, "root")
        self.assertEqual(root_for_first, root_for_second)

    def test_split_is_deterministic_for_same_root(self):
        first = stable_split("root", 5)
        second = stable_split("root", 5)
        self.assertEqual(first, second)

    def test_rejects_broken_role_order(self):
        broken = dict(self.rows)
        broken["followup"] = dict(self.rows["followup"], role="assistant")
        self.assertIsNone(conversation_for(broken["reply"], broken, 8))


if __name__ == "__main__":
    unittest.main()
