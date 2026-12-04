"""Unit, integration, parity, and security tests for the Python Engine Service."""

from __future__ import annotations

import json
import random
import time
from typing import Any

import pytest
from fastapi.testclient import TestClient

from service.adapter import (
    GameAlreadyOverError,
    InvalidMoveError,
    create_game_board,
    execute_turn,
    get_computer_move,
    get_game_state,
    make_player_move,
)
from service.app import create_app
from service.security import compute_hmac_signature
from src.domain.board import Board
from src.repository.board_repository import BoardActions, ComputerStrategy
from src.services.services import Services

TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"


def signed_post(
    client: TestClient,
    path: str,
    payload: dict[str, Any],
    *,
    secret: str = TEST_SECRET,
    timestamp: int | None = None,
) -> Any:
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    ts = str(int(time.time()) if timestamp is None else timestamp)
    sig = compute_hmac_signature(secret, ts, raw)
    return client.post(
        path,
        content=raw,
        headers={
            "Content-Type": "application/json",
            "X-Engine-Timestamp": ts,
            "X-Engine-Signature": sig,
        },
    )


def signed_get(
    client: TestClient,
    path: str,
    *,
    secret: str = TEST_SECRET,
    timestamp: int | None = None,
) -> Any:
    ts = str(int(time.time()) if timestamp is None else timestamp)
    sig = compute_hmac_signature(secret, ts, b"")
    return client.get(
        path,
        headers={
            "X-Engine-Timestamp": ts,
            "X-Engine-Signature": sig,
        },
    )


class TestAdapterEquivalenceAndMechanics:
    def test_initial_board_shape_and_values(self) -> None:
        board = create_game_board()
        assert len(board) == 6
        assert all(len(row) == 7 for row in board)
        assert all(cell == 0 for row in board for cell in row)

    @pytest.mark.parametrize(
        ("difficulty_name", "difficulty_code"),
        [("easy", 1), ("medium", 2), ("hard", 3), ("godlike", 4)],
    )
    def test_adapter_matches_direct_engine_invocation_identically(
        self, difficulty_name: str, difficulty_code: int
    ) -> None:
        """Verifies API integration produces the exact same board & moves as direct engine calls."""
        for seed in range(15):
            # Direct legacy engine execution
            random.seed(5000 + seed)
            raw_board = Board()
            raw_actions = BoardActions(raw_board, None)
            raw_strategy = ComputerStrategy(raw_actions)
            raw_actions.computer_strategy = raw_strategy
            raw_services = Services(raw_actions)

            col = (seed % 7) + 1
            raw_services.add_move_on_board(col, "1")
            raw_services.computer_move(difficulty_code)
            expected_grid = [
                [int(raw_services.get_board()[r][c]) for c in range(1, 8)] for r in range(1, 7)
            ]

            # Adapter execution under identical RNG seed
            random.seed(5000 + seed)
            outcome = execute_turn(create_game_board(), col, difficulty_name)  # type: ignore[arg-type]
            assert outcome.board == expected_grid
            assert outcome.status == "in_progress"
            assert outcome.computer_move is not None

    def test_granular_adapter_methods_round_trip(self) -> None:
        grid = create_game_board()
        grid_after_user, u_move = make_player_move(grid, 4)
        assert u_move.column == 4
        assert u_move.row == 6
        assert grid_after_user[5][3] == 1

        random.seed(42)
        grid_after_comp, c_move = get_computer_move(grid_after_user, "hard")
        assert c_move.player == 2
        assert 1 <= c_move.column <= 7
        state = get_game_state(grid_after_comp)
        assert state.status == "in_progress"
        assert len(state.valid_columns) == 7

    def test_adapter_rejects_column_8_and_bool_and_full_columns(self) -> None:
        grid = create_game_board()
        for invalid in (0, 8, -1, True):
            with pytest.raises(InvalidMoveError):
                execute_turn(grid, invalid, "easy")  # type: ignore[arg-type]

        # Fill column 2 completely without creating 4-in-a-row
        col_vals = [1, 2, 1, 2, 1, 2]
        for r, val in enumerate(col_vals):
            grid[r][1] = val
        with pytest.raises(InvalidMoveError):
            execute_turn(grid, 2, "easy")

    def test_user_winning_move_skips_computer_turn_and_locates_winning_four(self) -> None:
        grid = create_game_board()
        # User has (5,0), (5,1), (5,2); Computer has (4,0), (4,1), (4,2)
        for c in (0, 1, 2):
            grid[5][c] = 1
            grid[4][c] = 2

        outcome = execute_turn(grid, 4, "godlike")
        assert outcome.status == "completed"
        assert outcome.result == "user_win"
        assert outcome.computer_move is None
        assert len(outcome.winning_cells) == 4
        assert [(w.row, w.col) for w in outcome.winning_cells] == [
            (5, 0),
            (5, 1),
            (5, 2),
            (5, 3),
        ]

    def test_move_on_completed_board_raises_conflict(self) -> None:
        grid = create_game_board()
        for c in range(4):
            grid[5][c] = 1
        for c in range(4):
            grid[4][c] = 2
        with pytest.raises(GameAlreadyOverError):
            execute_turn(grid, 5, "easy")


class TestFastApiEndpointsAndSecurity:
    def test_healthz_is_public(self) -> None:
        client = TestClient(create_app(hmac_secret=TEST_SECRET))
        resp = client.get("/healthz")
        assert resp.status_code == 200
        assert resp.json() == {"status": "ok"}

    def test_signed_turn_and_state_endpoints_succeed(self) -> None:
        client = TestClient(create_app(hmac_secret=TEST_SECRET))
        init_resp = signed_get(client, "/v1/initial-board")
        assert init_resp.status_code == 200
        board = init_resp.json()["board"]

        turn_resp = signed_post(
            client,
            "/v1/turn",
            {"board": board, "column": 4, "difficulty": "godlike"},
        )
        assert turn_resp.status_code == 200
        body = turn_resp.json()
        assert body["userMove"] == {"player": 1, "column": 4, "row": 6}
        assert body["computerMove"] is not None
        assert body["status"] == "in_progress"

        state_resp = signed_post(client, "/v1/state", {"board": body["board"]})
        assert state_resp.status_code == 200
        assert state_resp.json()["status"] == "in_progress"

    def test_rejects_unsigned_tampered_and_expired_hmac_requests(self) -> None:
        client = TestClient(create_app(hmac_secret=TEST_SECRET))
        payload = {"board": create_game_board(), "column": 4, "difficulty": "easy"}

        # Missing headers
        r_missing = client.post("/v1/turn", json=payload)
        assert r_missing.status_code == 401

        # Expired timestamp (replay attack)
        r_expired = signed_post(client, "/v1/turn", payload, timestamp=int(time.time()) - 300)
        assert r_expired.status_code == 401

        # Wrong secret
        r_wrong_secret = signed_post(
            client,
            "/v1/turn",
            payload,
            secret="f" * 64,
        )
        assert r_wrong_secret.status_code == 401

        # Tampered body with valid timestamp + signature for a different column
        raw_orig = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        ts = str(int(time.time()))
        sig = compute_hmac_signature(TEST_SECRET, ts, raw_orig)
        tampered = json.dumps({**payload, "column": 1}, separators=(",", ":")).encode("utf-8")
        r_tampered = client.post(
            "/v1/turn",
            content=tampered,
            headers={
                "Content-Type": "application/json",
                "X-Engine-Timestamp": ts,
                "X-Engine-Signature": sig,
            },
        )
        assert r_tampered.status_code == 401

    def test_rejects_floating_pieces_turn_imbalance_unknown_fields_and_oversized_body(self) -> None:
        client = TestClient(create_app(hmac_secret=TEST_SECRET))

        # Floating piece at row 2 with empty cells below
        floating = create_game_board()
        floating[2][3] = 1
        floating[5][0] = 2
        assert (
            signed_post(
                client, "/v1/turn", {"board": floating, "column": 4, "difficulty": "easy"}
            ).status_code
            == 422
        )

        # Turn parity mismatch (user has 1 piece, computer has 0)
        imbalanced = create_game_board()
        imbalanced[5][3] = 1
        assert (
            signed_post(
                client, "/v1/turn", {"board": imbalanced, "column": 4, "difficulty": "easy"}
            ).status_code
            == 422
        )

        # Unknown extra field rejected (strict schema)
        assert (
            signed_post(
                client,
                "/v1/turn",
                {
                    "board": create_game_board(),
                    "column": 4,
                    "difficulty": "easy",
                    "user_id": "injected",
                },
            ).status_code
            == 422
        )

        # Oversized body (> 16 KB) rejected with 413 before parsing
        huge = b'{"padding":"' + (b"A" * 20_000) + b'"}'
        ts = str(int(time.time()))
        sig = compute_hmac_signature(TEST_SECRET, ts, huge)
        r_huge = client.post(
            "/v1/turn",
            content=huge,
            headers={
                "Content-Type": "application/json",
                "X-Engine-Timestamp": ts,
                "X-Engine-Signature": sig,
            },
        )
        assert r_huge.status_code == 413

    def test_production_mode_disables_docs_and_enforces_secret_length(self) -> None:
        with pytest.raises(RuntimeError):
            create_app(hmac_secret="short", environment="production")

        prod_client = TestClient(create_app(hmac_secret=TEST_SECRET, environment="production"))
        assert prod_client.get("/docs").status_code == 404
        assert prod_client.get("/openapi.json").status_code == 404
