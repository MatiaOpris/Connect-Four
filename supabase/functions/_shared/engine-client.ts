import type { Difficulty, GameResult, WinningCellDto } from './contract.ts';
import { ApiError } from './http.ts';

export interface EngineMoveStep {
  player: 1 | 2;
  column: number;
  row: number;
}

export interface EngineTurnResponse {
  board: number[][];
  userMove: EngineMoveStep;
  computerMove: EngineMoveStep | null;
  status: 'in_progress' | 'completed';
  result: GameResult | null;
  winningCells: WinningCellDto[];
}

export interface EngineClient {
  playTurn(params: {
    board: number[][];
    column: number;
    difficulty: Difficulty;
  }): Promise<EngineTurnResponse>;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function signEnginePayload(
  secret: string,
  timestamp: string,
  rawBody: string,
): Promise<string> {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    cryptoKey,
    enc.encode(`${timestamp}.${rawBody}`),
  );
  return bytesToHex(new Uint8Array(signature));
}

export class HttpEngineClient implements EngineClient {
  private readonly baseUrl: string;
  private readonly hmacSecret: string;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: { baseUrl: string; hmacSecret: string; fetchImpl?: typeof fetch }) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
    this.hmacSecret = opts.hmacSecret;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async playTurn(params: {
    board: number[][];
    column: number;
    difficulty: Difficulty;
  }): Promise<EngineTurnResponse> {
    if (this.hmacSecret.length < 32) {
      throw new Error('ENGINE_HMAC_SECRET is missing or shorter than 32 characters');
    }

    const rawBody = JSON.stringify({
      board: params.board,
      column: params.column,
      difficulty: params.difficulty,
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await signEnginePayload(this.hmacSecret, timestamp, rawBody);

    const response = await this.fetchImpl(`${this.baseUrl}/v1/turn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Engine-Timestamp': timestamp,
        'X-Engine-Signature': signature,
      },
      body: rawBody,
    });

    if (response.status === 422) {
      throw new ApiError(422, 'INVALID_MOVE', 'Selected column is invalid or already full');
    }
    if (response.status === 409) {
      throw new ApiError(409, 'GAME_ALREADY_FINISHED', 'Game is already finished');
    }
    if (!response.ok) {
      throw new Error(`Engine service returned unexpected status ${response.status}`);
    }

    return (await response.json()) as EngineTurnResponse;
  }
}
