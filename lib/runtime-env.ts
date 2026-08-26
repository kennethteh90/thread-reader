import { AsyncLocalStorage } from "node:async_hooks";

export type RuntimeBindings = {
  DB?: D1Database;
  RATE_LIMIT_HMAC_KEY?: string;
};

const runtimeBindings = new AsyncLocalStorage<RuntimeBindings>();

export function runWithRuntimeBindings<T>(
  bindings: RuntimeBindings,
  operation: () => Promise<T>,
) {
  return runtimeBindings.run(bindings, operation);
}

export function getRuntimeBindings() {
  const bindings = runtimeBindings.getStore();
  if (!bindings) throw new Error("Cloudflare runtime bindings are unavailable");
  return bindings;
}
