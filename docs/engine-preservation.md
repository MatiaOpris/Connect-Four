# Game Engine Preservation Report

The original Python Connect Four engine (`Board`, `BoardActions`, `ComputerStrategy`, `Services`) is preserved inside `engine/src/` as the sole authoritative source of truth for board rules, move validation, win/draw detection, and all four AI difficulty strategies.

## Baseline & Crash-Only Guard

During initial inspection of commit `aee72c2`, randomized simulation across 300 games per difficulty revealed two runtime crashes in the original engine:

| Difficulty | Original `aee72c2` Crash Rate | Root Cause |
|---|---|---|
| Easy | 0.0% | — |
| Medium | 64.7% | `IndexError` in `medium_difficulty_move` reading `column + 1` at col 7 / `row + 1` at row 6 |
| Hard | 0.0% | — |
| Godlike | 42.0% | `TypeError` in `minimax` when `get_next_open_row` returns `None` for a column full on the simulated board |

To preserve **100% identical AI behavior** while preventing server crashes:
1. `engine/src/repository/board_repository.py` was restored to `aee72c2` with **only 4 boundary guards** added at those two crash sites.
2. `engine/src/domain/board.py` and `engine/src/services/services.py` remain untouched (with `TestBoard` extracted to `engine/src/tests/test_board.py`).
3. Obsolete UI entry points (`main.py`, `user_interface.py`, `GUI_repository.py`) were removed.

## Verification

- **Golden-Master Parity (`engine/tests/test_engine_preservation.py`)**: Evaluates 500 reachable positions × 4 difficulties (`engine/tests/fixtures/golden_aee72c2.json`) under identical RNG seeds. Every non-crashing decision matches `aee72c2` **100.00%**, and every previously crashing state now returns a legal column in `1..7`.
- **Adapter Equivalence (`engine/tests/test_engine_service.py`)**: Confirms `service/adapter.py` (`create_game_board`, `make_player_move`, `get_computer_move`, `get_game_state`, `execute_turn`) produces identical boards and moves to direct `Services` calls across all 4 difficulties.
