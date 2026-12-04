"""Strict Pydantic v2 request/response contracts for the stateless Python Engine Service."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

DifficultyLiteral = Literal["easy", "medium", "hard", "godlike"]
GameStatusLiteral = Literal["in_progress", "completed"]
GameResultLiteral = Literal["user_win", "computer_win", "draw"]


def validate_connect_four_grid(
    grid: list[list[int]], *, require_equal_turn_counts: bool
) -> list[list[int]]:
    if len(grid) != 6:
        raise ValueError("Board must contain exactly 6 rows")

    user_count = 0
    computer_count = 0

    for r_idx, row in enumerate(grid):
        if len(row) != 7:
            raise ValueError(f"Row {r_idx} must contain exactly 7 columns")
        for c_idx, cell in enumerate(row):
            if isinstance(cell, bool) or cell not in (0, 1, 2):
                raise ValueError(f"Cell ({r_idx}, {c_idx}) must be integer 0, 1, or 2")
            if cell == 1:
                user_count += 1
            elif cell == 2:
                computer_count += 1

    # Enforce gravity: no empty cell (0) may appear underneath a placed piece (1 or 2)
    for col in range(7):
        seen_piece = False
        for row in range(6):
            cell = grid[row][col]
            if cell != 0:
                seen_piece = True
            elif seen_piece:
                raise ValueError(
                    f"Gravity violation in column {col + 1}: empty cell below occupied cell"
                )

    if require_equal_turn_counts and user_count != computer_count:
        raise ValueError(
            f"Invalid turn parity for player move: user={user_count}, computer={computer_count}"
        )
    if not require_equal_turn_counts and user_count - computer_count not in (0, 1):
        raise ValueError(
            f"Invalid piece counts on board: user={user_count}, computer={computer_count}"
        )

    return grid


class TurnRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    board: list[list[int]] = Field(..., description="6x7 board grid (0=empty, 1=user, 2=computer)")
    column: int = Field(..., ge=1, le=7, description="1-based column index (1=A .. 7=G)")
    difficulty: DifficultyLiteral

    @field_validator("board")
    @classmethod
    def _check_board(cls, value: list[list[int]]) -> list[list[int]]:
        return validate_connect_four_grid(value, require_equal_turn_counts=True)


class StateInspectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    board: list[list[int]]

    @field_validator("board")
    @classmethod
    def _check_board(cls, value: list[list[int]]) -> list[list[int]]:
        return validate_connect_four_grid(value, require_equal_turn_counts=False)


class MoveStepModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    player: Literal[1, 2]
    column: int = Field(..., ge=1, le=7)
    row: int = Field(..., ge=1, le=6)


class WinningCellModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    row: int = Field(..., ge=0, le=5)
    col: int = Field(..., ge=0, le=6)


class TurnResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    board: list[list[int]]
    userMove: MoveStepModel
    computerMove: MoveStepModel | None
    status: GameStatusLiteral
    result: GameResultLiteral | None
    winningCells: list[WinningCellModel]


class StateInspectResponse(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    board: list[list[int]]
    status: GameStatusLiteral
    result: GameResultLiteral | None
    winningCells: list[WinningCellModel]
    validColumns: list[int]
