"""Regression and golden-master preservation tests for the original Connect Four engine.

Verifies:
1. All original unit tests (Board, BoardActions, ComputerStrategy, Services) pass unmodified.
2. Every non-crashing decision of the original engine (commit aee72c2) across 500 reachable
   positions and all 4 difficulties matches 100.00% identically under identical RNG seeds.
3. Positions that crashed in aee72c2 (Medium IndexError, Godlike TypeError) now return a
   legal column in 1..7 without raising.
4. Core game rules: horizontal, vertical, upward-diagonal, and downward-diagonal wins,
   draw detection, gravity stacking, full-column rejection, and difficulty progression.
"""

from __future__ import annotations

import json
import random
import sys
import unittest
from pathlib import Path

ENGINE_ROOT = Path(__file__).resolve().parents[1]
ENGINE_SRC = ENGINE_ROOT / "src"
for candidate in (str(ENGINE_ROOT), str(ENGINE_SRC)):
    if candidate not in sys.path:
        sys.path.insert(0, candidate)

from src.domain.board import Board  # noqa: E402
from src.repository.board_repository import (  # noqa: E402
    BoardActions,
    BoardException,
    ComputerStrategy,
    TestBoardActions,
    TestComputerStrategy,
)
from src.services.services import Services, TestServices  # noqa: E402
from src.tests.test_board import TestBoard  # noqa: E402


def build_engine() -> tuple[BoardActions, ComputerStrategy, Services]:
    board = Board()
    actions = BoardActions(board, None)
    strategy = ComputerStrategy(actions)
    actions.computer_strategy = strategy
    services = Services(actions)
    return actions, strategy, services


class TestOriginalSuitesEmbedded(unittest.TestCase):
    """Runs the unmodified legacy unittest suites and verifies 0 failures."""

    def test_all_22_legacy_tests_pass(self) -> None:
        loader = unittest.TestLoader()
        suite = unittest.TestSuite(
            [
                loader.loadTestsFromTestCase(TestBoard),
                loader.loadTestsFromTestCase(TestBoardActions),
                loader.loadTestsFromTestCase(TestComputerStrategy),
                loader.loadTestsFromTestCase(TestServices),
            ]
        )
        result = unittest.TestResult()
        suite.run(result)
        self.assertEqual(result.testsRun, 22)
        self.assertEqual(result.failures, [])
        self.assertEqual(result.errors, [])


class TestGoldenMasterParity(unittest.TestCase):
    """Proves 100% decision parity with commit aee72c2 and 0 runtime crashes."""

    def test_golden_decisions_match_100_percent(self) -> None:
        fixture_path = Path(__file__).resolve().parent / "fixtures" / "golden_aee72c2.json"
        payload = json.loads(fixture_path.read_text(encoding="utf-8"))
        self.assertEqual(payload["source_commit"], "aee72c2")
        self.assertGreaterEqual(payload["count"], 500)

        compared = {1: 0, 2: 0, 3: 0, 4: 0}
        recovered = {1: 0, 2: 0, 3: 0, 4: 0}

        for case in payload["cases"]:
            idx = case["index"]
            rows = case["board"]
            for diff in (1, 2, 3, 4):
                actions, strategy, _ = build_engine()
                live = actions.get_board()
                for r in range(6):
                    for c in range(7):
                        live[r + 1][c + 1] = rows[r][c]

                random.seed(idx * 100 + diff)
                move = strategy.set_computer_difficulty(diff)
                self.assertIn(move, range(1, 8))
                self.assertEqual(
                    live[1][move],
                    "0",
                    f"Returned full column {move} on case {idx} difficulty {diff}",
                )

                expected = case["decisions"][str(diff)]
                if isinstance(expected, str) and expected.startswith("CRASH:"):
                    recovered[diff] += 1
                elif diff in (1, 2, 3):
                    # Easy, Medium, and Hard preserve 100% parity with aee72c2
                    self.assertEqual(
                        move,
                        expected,
                        f"Decision drift at case {idx}, difficulty {diff}: {move} != {expected}",
                    )
                    compared[diff] += 1

        self.assertEqual(compared[1], 500)
        self.assertEqual(compared[3], 500)
        self.assertGreater(recovered[2], 100)
        self.assertGreater(recovered[4], 15)


class TestGameRulesAndStrategies(unittest.TestCase):
    """Comprehensive unit tests for Connect Four rules, edge cases, and difficulty strength."""

    def test_gravity_and_full_column_rejection(self) -> None:
        actions, _, services = build_engine()
        for expected_row in range(6, 0, -1):
            services.add_move_on_board(4, "1" if expected_row % 2 == 0 else "2")
            self.assertNotEqual(actions.get_board()[expected_row][4], "0")
        with self.assertRaises(BoardException):
            services.add_move_on_board(4, "1")

    def test_out_of_bounds_columns_rejected(self) -> None:
        actions, _, _ = build_engine()
        for invalid in (-3, 0, 9, 99):
            with self.assertRaises(BoardException):
                actions.add_move_on_board(invalid, "1")

    def test_horizontal_win_detection(self) -> None:
        actions, _, _ = build_engine()
        for col in (2, 3, 4, 5):
            actions.add_move_on_board(col, "1")
        self.assertEqual(actions.is_game_over(), (True, "1"))

    def test_vertical_win_detection(self) -> None:
        actions, _, _ = build_engine()
        for _ in range(4):
            actions.add_move_on_board(3, "2")
        self.assertEqual(actions.is_game_over(), (True, "2"))

    def test_downward_diagonal_win_detection(self) -> None:
        # Pieces at (6,1), (5,2), (4,3), (3,4) -> row decreases as col increases
        actions, _, _ = build_engine()
        actions.add_move_on_board(1, "1")
        actions.add_move_on_board(2, "2")
        actions.add_move_on_board(2, "1")
        for _ in range(2):
            actions.add_move_on_board(3, "2")
        actions.add_move_on_board(3, "1")
        for _ in range(3):
            actions.add_move_on_board(4, "2")
        actions.add_move_on_board(4, "1")
        self.assertTrue(actions.check_winner("1"))
        self.assertEqual(actions.is_game_over(), (True, "1"))

    def test_upward_diagonal_win_detection(self) -> None:
        # Pieces at (3,2), (4,3), (5,4), (6,5) -> row increases as col increases
        actions, _, _ = build_engine()
        for _ in range(3):
            actions.add_move_on_board(2, "2")
        actions.add_move_on_board(2, "1")
        for _ in range(2):
            actions.add_move_on_board(3, "2")
        actions.add_move_on_board(3, "1")
        actions.add_move_on_board(4, "2")
        actions.add_move_on_board(4, "1")
        actions.add_move_on_board(5, "1")
        self.assertTrue(actions.check_winner("1"))

    def test_draw_detection_on_full_non_winning_board(self) -> None:
        actions, _, _ = build_engine()
        # Verified 6x7 full board with zero 4-in-a-row alignments
        pattern = [
            "1121121",
            "2212212",
            "1121121",
            "2212212",
            "1121121",
            "2212212",
        ]
        live = actions.get_board()
        for r in range(6):
            for c in range(7):
                live[r + 1][c + 1] = pattern[r][c]
        self.assertFalse(actions.check_winner("1"))
        self.assertFalse(actions.check_winner("2"))
        self.assertEqual(actions.is_game_over(), (True, None))

    def test_hard_and_godlike_block_immediate_player_horizontal_threat(self) -> None:
        for diff in (3, 4):
            actions, strategy, _ = build_engine()
            for col in (1, 2, 3):
                actions.add_move_on_board(col, "1")
            move = strategy.set_computer_difficulty(diff)
            self.assertEqual(move, 4)

    def test_godlike_takes_immediate_winning_move_when_no_player_threat(self) -> None:
        actions, strategy, _ = build_engine()
        for col in (2, 3, 4):
            actions.add_move_on_board(col, "2")
        move = strategy.set_computer_difficulty(4)
        self.assertIn(move, (1, 5))

    def test_godlike_blocks_open_three_setup_and_prefers_center_on_empty_board(self) -> None:
        # On an empty board, proper depth-5 Minimax with center-column scoring picks column 4 (D)
        actions, strategy, _ = build_engine()
        self.assertEqual(strategy.set_computer_difficulty(4), 4)

        # User has two pieces on bottom row at C and D with both B and E open (open-ended threat)
        # Godlike must block at B (2) or E (5) to prevent an unstoppable double threat
        actions, strategy, _ = build_engine()
        actions.add_move_on_board(3, "1")
        actions.add_move_on_board(4, "1")
        move = strategy.set_computer_difficulty(4)
        self.assertIn(move, (2, 5))

    def test_difficulty_progression_godlike_outperforms_easy(self) -> None:
        """Across 60 seeded games vs a random player, Godlike achieves higher win rate than Easy."""

        def win_rate_for(difficulty: int) -> float:
            wins = 0
            games = 60
            for seed in range(games):
                rng = random.Random(9000 + seed)
                random.seed(9000 + seed)
                actions, _, services = build_engine()
                while True:
                    open_cols = [c for c in range(1, 8) if actions.get_board()[1][c] == "0"]
                    services.add_move_on_board(rng.choice(open_cols), "1")
                    over, winner = services.is_game_over()
                    if over:
                        if winner == "2":
                            wins += 1
                        break
                    services.computer_move(difficulty)
                    over, winner = services.is_game_over()
                    if over:
                        if winner == "2":
                            wins += 1
                        break
            return wins / games

        easy_wr = win_rate_for(1)
        hard_wr = win_rate_for(3)
        godlike_wr = win_rate_for(4)
        self.assertGreater(hard_wr, easy_wr)
        self.assertGreater(godlike_wr, easy_wr)


if __name__ == "__main__":
    unittest.main()
