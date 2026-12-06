// Uretilen API istemcisi: `npm run gen:api` (kaynak: api/openapi.yaml). Sema filo backend'inden uretilir ve
// ana repodan `npm run sync:api` ile guncellenir.
// Ciktiyi elle duzenleme; CI uretip fark olmadigini kontrol eder.
import { defineConfig } from "orval";

const input = { target: "api/openapi.yaml" };

export default defineConfig({
  movera: {
    input,
    output: {
      mode: "split",
      target: "src/api/generated/movera.ts",
      schemas: "src/api/generated/model",
      client: "react-query",
      httpClient: "fetch",
      clean: true,
      override: {
        mutator: { path: "src/api/fetcher.ts", name: "apiFetch" },
        fetch: { includeHttpResponseReturnType: false },
        query: { version: 5 },
      },
    },
  },
  moveraZod: {
    input,
    output: { mode: "single", target: "src/api/generated/movera.zod.ts", client: "zod" },
  },
});
