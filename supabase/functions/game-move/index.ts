import { createGameMoveHandler } from '../_shared/game-service.ts';
import { buildProductionEdgeDependencies } from '../_shared/supabase-deps.ts';

if (import.meta.main) {
  const handler = createGameMoveHandler(buildProductionEdgeDependencies());
  Deno.serve(handler);
}
