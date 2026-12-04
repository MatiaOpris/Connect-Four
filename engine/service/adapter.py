"""Integration adapter bridging API requests to the preserved Python Connect Four engine.

IMPORTANT ARCHITECTURAL INVARIANT:
This module NEVER reimplements game rules, move validation, win/draw detection, or AI
decision-making. All mechanics and computer moves are delegated directly to the original
`Board`, `BoardActions`, `ComputerStrategy`, and `Services` classes in `engine/src/`.
"""

from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

ENGINE_ROOT = Path(__file__).resolve().parents[1]
if str(ENGINE_ROOT) not in sys.path:
    sys.path.insert(0, str(ENGINE_ROOT))

from src.domain.board import Board  # noqa: E402
from src.repository.board_repository import (  # noqa: E402
    BoardActions,
    BoardException,
    ComputerStrategy,
)
from src.services.services import Services  # noqa: E402

DifficultyName = Literal["easy", "medium", "hard", "godlike"]
GameResultName = Literal["user_win", "computer_win", "draw"]

DIFFICULTY_TO_ENGINE_CODE: dict[DifficultyName, int] = {
    "easy": 1,
    "medium": 2,
    "hard": 3,
    "godlike": 4,
}


class EngineDomainError(Exception):
    """Base exception for domain-level move/state rejections."""


class InvalidMoveError(EngineDomainError):
    """Raised when a player attempts an out-of-bounds or full-column move."""


class GameAlreadyOverError(EngineDomainError):
    """Raised when a move is submitted to an already finished board."""


@dataclass(frozen=True)
class MoveCoordinate:
    player: Literal[1, 2]
    column: int  # 1..7
    row: int  # 1..6


@dataclass(frozen=True)
class WinningCoordinate:
    row: int  # 0..5
    col: int  # 0..6


@dataclass(frozen=True)
class EngineTurnResult:
    board: list[list[int]]
    user_move: MoveCoordinate
    computer_move: MoveCoordinate | None
    status: Literal["in_progress", "completed"]
    result: GameResultName | None
    winning_cells: list[WinningCoordinate]


@dataclass(frozen=True)
class EngineBoardInspection:
    board: list[list[int]]
    status: Literal["in_progress", "completed"]
    result: GameResultName | None
    winning_cells: list[WinningCoordinate]
    valid_columns: list[int]


def _instantiate_engine() -> tuple[BoardActions, ComputerStrategy, Services]:
    """Wires Board, BoardActions, ComputerStrategy, and Services identically to legacy main.py."""
    board = Board()
    board_action = BoardActions(board, None)
    computer_strategy = ComputerStrategy(board_action)
    board_action.computer_strategy = computer_strategy
    services = Services(board_action)
    return board_action, computer_strategy, services


def _load_grid_into_engine(board_action: BoardActions, grid: list[list[int]]) -> None:
    """Hydrates a 6x7 integer grid in-place into the engine's 7x8 string matrix."""
    live = board_action.get_board()
    for r in range(6):
        for c in range(7):
            live[r + 1][c + 1] = str(grid[r][c])


def _extract_grid_from_engine(services: Services) -> list[list[int]]:
    """Extracts the playable 6x7 cells (rows 1..6, cols 1..7) as integers 0/1/2."""
    live = services.get_board()
    return [[int(live[r][c]) for c in range(1, 8)] for r in range(1, 7)]


def _locate_winning_four(grid: list[list[int]], player_num: int) -> list[WinningCoordinate]:
    """Presentation-only helper called AFTER the engine has authoritatively declared a winner.

    Scans in the exact order of `BoardActions.check_winner` (horizontal, vertical,
    downward-right diagonal, upward-right diagonal) to return the 4 aligned coordinates
    for UI highlighting. Never used to decide whether a win occurred.
    """
    # Horizontal
    for r in range(6):
        for c in range(4):
            if all(grid[r][c + i] == player_num for i in range(4)):
                return [WinningCoordinate(row=r, col=c + i) for i in range(4)]

    # Vertical
    for r in range(3):
        for c in range(7):
            if all(grid[r + i][c] == player_num for i in range(4)):
                return [WinningCoordinate(row=r + i, col=c) for i in range(4)]

    # Downward-right (called "upward diagonal" in original engine)
    for r in range(3):
        for c in range(4):
            if all(grid[r + i][c + i] == player_num for i in range(4)):
                return [WinningCoordinate(row=r + i, col=c + i) for i in range(4)]

    # Upward-right (called "downwards diagonal" in original engine)
    for r in range(3, 6):
        for c in range(4):
            if all(grid[r - i][c + i] == player_num for i in range(4)):
                return [WinningCoordinate(row=r - i, col=c + i) for i in range(4)]

    return []


def _map_winner_to_result(winner: str | None) -> GameResultName:
    if winner == "1":
        return "user_win"
    if winner == "2":
        return "computer_win"
    return "draw"


def create_game_board() -> list[list[int]]:
    """Returns a fresh 6x7 board initialized by the original `Board` + `BoardActions`."""
    _, _, services = _instantiate_engine()
    return _extract_grid_from_engine(services)


def get_game_state(grid: list[list[int]]) -> EngineBoardInspection:
    """Evaluates authoritative game status, winner, and valid moves via the original engine."""
    board_action, computer_strategy, services = _instantiate_engine()
    _load_grid_into_engine(board_action, grid)

    over, winner = services.is_game_over()
    extracted = _extract_grid_from_engine(services)
    if over:
        result = _map_winner_to_result(winner)
        winning_cells = _locate_winning_four(extracted, int(winner)) if winner in ("1", "2") else []
        return EngineBoardInspection(
            board=extracted,
            status="completed",
            result=result,
            winning_cells=winning_cells,
            valid_columns=[],
        )

    valid_columns = computer_strategy.get_valid_moves()
    return EngineBoardInspection(
        board=extracted,
        status="in_progress",
        result=None,
        winning_cells=[],
        valid_columns=valid_columns,
    )


def make_player_move(grid: list[list[int]], column: int) -> tuple[list[list[int]], MoveCoordinate]:
    """Applies a single player ('1') move via the original `Services.add_move_on_board`."""
    if not isinstance(column, int) or isinstance(column, bool) or column < 1 or column > 7:
        raise InvalidMoveError("Column must be an integer between 1 and 7")

    board_action, _, services = _instantiate_engine()
    _load_grid_into_engine(board_action, grid)

    if services.is_game_over()[0]:
        raise GameAlreadyOverError("Cannot play on a finished game")

    before = _extract_grid_from_engine(services)
    try:
        services.add_move_on_board(column, "1")
    except BoardException as exc:
        raise InvalidMoveError(str(exc)) from exc

    after = _extract_grid_from_engine(services)
    placed_row = next(r + 1 for r in range(6) if before[r][column - 1] != after[r][column - 1])
    return after, MoveCoordinate(player=1, column=column, row=placed_row)


def get_computer_move(
    grid: list[list[int]], difficulty: DifficultyName
) -> tuple[list[list[int]], MoveCoordinate]:
    """Generates and applies the computer ('2') response via `Services.computer_move`."""
    if difficulty not in DIFFICULTY_TO_ENGINE_CODE:
        raise ValueError(f"Unsupported difficulty: {difficulty}")

    board_action, _, services = _instantiate_engine()
    _load_grid_into_engine(board_action, grid)

    if services.is_game_over()[0]:
        raise GameAlreadyOverError("Cannot generate computer move on a finished game")

    before = _extract_grid_from_engine(services)
    services.computer_move(DIFFICULTY_TO_ENGINE_CODE[difficulty])
    after = _extract_grid_from_engine(services)

    placed = next((r + 1, c + 1) for r in range(6) for c in range(7) if before[r][c] != after[r][c])
    return after, MoveCoordinate(player=2, column=placed[1], row=placed[0])


def execute_turn(
    grid: list[list[int]],
    column: int,
    difficulty: DifficultyName,
) -> EngineTurnResult:
    """Executes an authoritative player move and conditional computer response."""
    if not isinstance(column, int) or isinstance(column, bool) or column < 1 or column > 7:
        raise InvalidMoveError("Column must be an integer between 1 and 7")
    if difficulty not in DIFFICULTY_TO_ENGINE_CODE:
        raise ValueError(f"Unsupported difficulty: {difficulty}")

    board_action, _, services = _instantiate_engine()
    _load_grid_into_engine(board_action, grid)

    if services.is_game_over()[0]:
        raise GameAlreadyOverError("Game is already completed")

    before_user = _extract_grid_from_engine(services)
    try:
        services.add_move_on_board(column, "1")
    except BoardException as exc:
        raise InvalidMoveError(str(exc)) from exc

    after_user = _extract_grid_from_engine(services)
    user_row = next(
        r + 1 for r in range(6) if before_user[r][column - 1] != after_user[r][column - 1]
    )
    user_coord = MoveCoordinate(player=1, column=column, row=user_row)

    over_after_user, winner_after_user = services.is_game_over()
    if over_after_user:
        result = _map_winner_to_result(winner_after_user)
        winning_cells = (
            _locate_winning_four(after_user, int(winner_after_user))
            if winner_after_user in ("1", "2")
            else []
        )
        return EngineTurnResult(
            board=after_user,
            user_move=user_coord,
            computer_move=None,
            status="completed",
            result=result,
            winning_cells=winning_cells,
        )

    services.computer_move(DIFFICULTY_TO_ENGINE_CODE[difficulty])
    after_computer = _extract_grid_from_engine(services)
    comp_row, comp_col = next(
        (r + 1, c + 1)
        for r in range(6)
        for c in range(7)
        if after_user[r][c] != after_computer[r][c]
    )
    comp_coord = MoveCoordinate(player=2, column=comp_col, row=comp_row)

    over_after_comp, winner_after_comp = services.is_game_over()
    if over_after_comp:
        result = _map_winner_to_result(winner_after_comp)
        winning_cells = (
            _locate_winning_four(after_computer, int(winner_after_comp))
            if winner_after_comp in ("1", "2")
            else []
        )
        return EngineTurnResult(
            board=after_computer,
            user_move=user_coord,
            computer_move=comp_coord,
            status="completed",
            result=result,
            winning_cells=winning_cells,
        )

    return EngineTurnResult(
        board=after_computer,
        user_move=user_coord,
        computer_move=comp_coord,
        status="in_progress",
        result=None,
        winning_cells=[],
    )
