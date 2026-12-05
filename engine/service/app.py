"""FastAPI application exposing the preserved Connect Four engine to Edge Functions."""

from __future__ import annotations

import logging
import os
import uuid
from typing import Any

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from service.adapter import (
    GameAlreadyOverError,
    InvalidMoveError,
    create_game_board,
    execute_turn,
    get_game_state,
)
from service.schemas import (
    MoveStepModel,
    StateInspectRequest,
    StateInspectResponse,
    TurnRequest,
    TurnResponse,
    WinningCellModel,
)
from service.security import (
    MAX_BODY_BYTES,
    MIN_HMAC_SECRET_LEN,
    HmacVerificationError,
    load_hmac_secret,
    verify_hmac_request,
)

logger = logging.getLogger("connect_four.engine_service")


class PayloadTooLargeError(Exception):
    """Raised when a streaming/chunked body exceeds MAX_BODY_BYTES."""


def _error_payload(code: str, message: str, request_id: str) -> dict[str, Any]:
    return {
        "error": {
            "code": code,
            "message": message,
            "requestId": request_id,
        }
    }


def create_app(*, hmac_secret: str | None = None, environment: str | None = None) -> FastAPI:
    env = (environment or os.environ.get("ENGINE_ENV", "development")).lower()
    is_prod = env == "production"
    configured_secret = load_hmac_secret(hmac_secret)

    if is_prod and len(configured_secret) < MIN_HMAC_SECRET_LEN:
        raise RuntimeError("ENGINE_HMAC_SECRET must be at least 32 characters in production mode")

    app = FastAPI(
        title="Connect Four Engine Service",
        version="1.0.0",
        docs_url=None if is_prod else "/docs",
        redoc_url=None if is_prod else "/redoc",
        openapi_url=None if is_prod else "/openapi.json",
    )

    @app.middleware("http")
    async def request_context_and_size_guard(request: Request, call_next: Any) -> JSONResponse:
        request_id = request.headers.get("X-Request-Id") or str(uuid.uuid4())
        request.state.request_id = request_id

        content_length = request.headers.get("content-length")
        if content_length and content_length.isdigit() and int(content_length) > MAX_BODY_BYTES:
            return JSONResponse(
                status_code=413,
                content=_error_payload(
                    "PAYLOAD_TOO_LARGE",
                    "Request payload exceeds maximum allowed size",
                    request_id,
                ),
            )

        response = await call_next(request)
        response.headers["X-Request-Id"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        return response

    async def require_hmac(request: Request) -> None:
        raw_body = await request.body()
        if len(raw_body) > MAX_BODY_BYTES:
            raise PayloadTooLargeError("Request payload exceeds maximum allowed size")
        secret = load_hmac_secret(hmac_secret)
        verify_hmac_request(
            secret=secret,
            timestamp_header=request.headers.get("X-Engine-Timestamp"),
            signature_header=request.headers.get("X-Engine-Signature"),
            raw_body=raw_body,
        )

    @app.exception_handler(PayloadTooLargeError)
    async def _handle_payload_too_large(
        request: Request, exc: PayloadTooLargeError
    ) -> JSONResponse:
        req_id = getattr(request.state, "request_id", str(uuid.uuid4()))
        return JSONResponse(
            status_code=413,
            content=_error_payload("PAYLOAD_TOO_LARGE", str(exc), req_id),
        )

    @app.exception_handler(HmacVerificationError)
    async def _handle_hmac_error(request: Request, exc: HmacVerificationError) -> JSONResponse:
        req_id = getattr(request.state, "request_id", str(uuid.uuid4()))
        logger.warning("HMAC verification failed [%s]: %s", req_id, exc)
        return JSONResponse(
            status_code=401,
            content=_error_payload(
                "UNAUTHORIZED_ENGINE_CALL", "Unauthorized engine request", req_id
            ),
        )

    @app.exception_handler(InvalidMoveError)
    async def _handle_invalid_move(request: Request, exc: InvalidMoveError) -> JSONResponse:
        req_id = getattr(request.state, "request_id", str(uuid.uuid4()))
        return JSONResponse(
            status_code=422,
            content=_error_payload("INVALID_MOVE", str(exc), req_id),
        )

    @app.exception_handler(GameAlreadyOverError)
    async def _handle_game_over(request: Request, exc: GameAlreadyOverError) -> JSONResponse:
        req_id = getattr(request.state, "request_id", str(uuid.uuid4()))
        return JSONResponse(
            status_code=409,
            content=_error_payload("GAME_ALREADY_OVER", str(exc), req_id),
        )

    @app.exception_handler(RequestValidationError)
    async def _handle_validation_error(
        request: Request, _exc: RequestValidationError
    ) -> JSONResponse:
        req_id = getattr(request.state, "request_id", str(uuid.uuid4()))
        return JSONResponse(
            status_code=422,
            content=_error_payload(
                "VALIDATION_ERROR", "Malformed or invalid engine request", req_id
            ),
        )

    @app.exception_handler(Exception)
    async def _handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        req_id = getattr(request.state, "request_id", str(uuid.uuid4()))
        logger.exception("Unhandled engine error [%s]: %s", req_id, exc)
        return JSONResponse(
            status_code=500,
            content=_error_payload("INTERNAL_ENGINE_ERROR", "Internal engine error", req_id),
        )

    @app.get("/healthz")
    async def healthz() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/v1/initial-board", dependencies=[Depends(require_hmac)])
    async def initial_board() -> dict[str, list[list[int]]]:
        return {"board": create_game_board()}

    @app.post(
        "/v1/state",
        response_model=StateInspectResponse,
        dependencies=[Depends(require_hmac)],
    )
    async def inspect_state(payload: StateInspectRequest) -> StateInspectResponse:
        state = get_game_state(payload.board)
        return StateInspectResponse(
            board=state.board,
            status=state.status,
            result=state.result,
            winningCells=[WinningCellModel(row=w.row, col=w.col) for w in state.winning_cells],
            validColumns=state.valid_columns,
        )

    @app.post(
        "/v1/turn",
        response_model=TurnResponse,
        dependencies=[Depends(require_hmac)],
    )
    async def play_turn(payload: TurnRequest) -> TurnResponse:
        outcome = execute_turn(payload.board, payload.column, payload.difficulty)
        return TurnResponse(
            board=outcome.board,
            userMove=MoveStepModel(
                player=outcome.user_move.player,
                column=outcome.user_move.column,
                row=outcome.user_move.row,
            ),
            computerMove=(
                MoveStepModel(
                    player=outcome.computer_move.player,
                    column=outcome.computer_move.column,
                    row=outcome.computer_move.row,
                )
                if outcome.computer_move is not None
                else None
            ),
            status=outcome.status,
            result=outcome.result,
            winningCells=[WinningCellModel(row=w.row, col=w.col) for w in outcome.winning_cells],
        )

    return app
