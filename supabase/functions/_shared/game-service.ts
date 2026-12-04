import type { AuthTokenVerifier } from './auth.ts';
import { authenticateRequest } from './auth.ts';
import {
  type DbGameRow,
  type Difficulty,
  type GameResult,
  type GameSessionDto,
  type MoveRecordDto,
  mapDbGameToDto,
} from './contract.ts';
import type { EngineClient } from './engine-client.ts';
import {
  ApiError,
  buildSecurityHeaders,
  enforcePostJsonAndReadBody,
  jsonError,
  jsonSuccess,
  resolveAllowedOrigin,
} from './http.ts';
import {
  AbandonGameRequestSchema,
  CreateGameRequestSchema,
  MakeMoveRequestSchema,
  parseStrict,
} from './validation.ts';

export interface GameRepository {
  createGame(userId: string, difficulty: Difficulty): Promise<DbGameRow>;
  getOwnedGame(userId: string, gameId: string): Promise<DbGameRow | null>;
  applyTurn(params: {
    userId: string;
    gameId: string;
    expectedPly: number;
    boardState: number[][];
    newMoves: MoveRecordDto[];
    status: 'in_progress' | 'completed';
    result: GameResult | null;
  }): Promise<DbGameRow>;
  abandonGame(userId: string, gameId: string): Promise<DbGameRow>;
}

export interface EdgeHandlerDependencies {
  auth: AuthTokenVerifier;
  repo: GameRepository;
  engine: EngineClient;
  allowedOriginsCsv?: string;
}

function handlePreflight(req: Request, allowedOriginsCsv?: string): Response {
  const requestId = crypto.randomUUID();
  const origin = req.headers.get('Origin');
  if (origin && resolveAllowedOrigin(origin, allowedOriginsCsv) === null) {
    return new Response(null, { status: 403 });
  }
  return new Response(null, {
    status: 204,
    headers: buildSecurityHeaders(origin, requestId, allowedOriginsCsv),
  });
}

export function createGameCreateHandler(deps: EdgeHandlerDependencies) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') {
      return handlePreflight(req, deps.allowedOriginsCsv);
    }
    const requestId = crypto.randomUUID();
    const origin = req.headers.get('Origin');

    try {
      const principal = await authenticateRequest(req, deps.auth);
      const rawBody = await enforcePostJsonAndReadBody(req, deps.allowedOriginsCsv);
      const input = parseStrict(CreateGameRequestSchema, rawBody);

      const created = await deps.repo.createGame(principal.userId, input.difficulty);
      const dto: GameSessionDto = mapDbGameToDto(created, []);
      return jsonSuccess(dto, 201, origin, requestId, deps.allowedOriginsCsv);
    } catch (err) {
      return jsonError(err, origin, requestId, deps.allowedOriginsCsv);
    }
  };
}

export function createGameMoveHandler(deps: EdgeHandlerDependencies) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') {
      return handlePreflight(req, deps.allowedOriginsCsv);
    }
    const requestId = crypto.randomUUID();
    const origin = req.headers.get('Origin');

    try {
      const principal = await authenticateRequest(req, deps.auth);
      const rawBody = await enforcePostJsonAndReadBody(req, deps.allowedOriginsCsv);
      const input = parseStrict(MakeMoveRequestSchema, rawBody);

      const game = await deps.repo.getOwnedGame(principal.userId, input.gameId);
      if (!game) {
        throw new ApiError(404, 'GAME_NOT_FOUND', 'Game session not found');
      }
      if (game.status !== 'in_progress') {
        throw new ApiError(409, 'GAME_ALREADY_FINISHED', 'Game session is already finished');
      }
      if (game.moves.length !== input.expectedPly) {
        throw new ApiError(409, 'STALE_GAME_STATE', 'Game state has advanced; refresh session');
      }

      const turn = await deps.engine.playTurn({
        board: game.board_state,
        column: input.column,
        difficulty: game.difficulty,
      });

      const newMoves: MoveRecordDto[] = [
        {
          ply: input.expectedPly + 1,
          player: 1,
          column: turn.userMove.column,
          row: turn.userMove.row,
        },
      ];
      if (turn.computerMove) {
        newMoves.push({
          ply: input.expectedPly + 2,
          player: 2,
          column: turn.computerMove.column,
          row: turn.computerMove.row,
        });
      }

      const updated = await deps.repo.applyTurn({
        userId: principal.userId,
        gameId: game.id,
        expectedPly: input.expectedPly,
        boardState: turn.board,
        newMoves,
        status: turn.status,
        result: turn.result,
      });

      const dto: GameSessionDto = mapDbGameToDto(updated, turn.winningCells);
      return jsonSuccess(dto, 200, origin, requestId, deps.allowedOriginsCsv);
    } catch (err) {
      return jsonError(err, origin, requestId, deps.allowedOriginsCsv);
    }
  };
}

export function createGameAbandonHandler(deps: EdgeHandlerDependencies) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') {
      return handlePreflight(req, deps.allowedOriginsCsv);
    }
    const requestId = crypto.randomUUID();
    const origin = req.headers.get('Origin');

    try {
      const principal = await authenticateRequest(req, deps.auth);
      const rawBody = await enforcePostJsonAndReadBody(req, deps.allowedOriginsCsv);
      const input = parseStrict(AbandonGameRequestSchema, rawBody);

      const abandoned = await deps.repo.abandonGame(principal.userId, input.gameId);
      const dto: GameSessionDto = mapDbGameToDto(abandoned, []);
      return jsonSuccess(dto, 200, origin, requestId, deps.allowedOriginsCsv);
    } catch (err) {
      return jsonError(err, origin, requestId, deps.allowedOriginsCsv);
    }
  };
}
