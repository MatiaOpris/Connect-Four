import { createGameAbandonHandler } from "../_shared/game-service.ts";
import { buildProductionEdgeDependencies } from "../_shared/supabase-deps.ts";

if (import.meta.main) {
  const handler = createGameAbandonHandler(buildProductionEdgeDependencies());
  Deno.serve(handler);
}
