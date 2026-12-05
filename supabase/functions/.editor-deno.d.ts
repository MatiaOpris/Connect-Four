// Ambient editor-only types so standard TypeScript language servers recognize Deno globals.
// Deno CLI & Supabase Edge Runtime use `deno.json` and ignore `tsconfig.json`.
declare namespace Deno {
  export const env: {
    get(key: string): string | undefined;
  };
  export function serve(
    handler: (req: Request) => Response | Promise<Response>,
  ): void;
  export function test(name: string, fn: () => void | Promise<void>): void;
}
