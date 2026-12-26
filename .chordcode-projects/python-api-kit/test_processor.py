import unittest
from processor import summarize_metrics

class TestProcessor(unittest.TestCase):
    def test_summary(self):
        res = summarize_metrics([10, 20, 30])
        self.assertEqual(res["mean"], 20.0)
        self.assertEqual(res["count"], 3)

    def test_empty(self):
        res = summarize_metrics([])
        self.assertEqual(res["count"], 0)

if __name__ == "__main__":
    unittest.main()
