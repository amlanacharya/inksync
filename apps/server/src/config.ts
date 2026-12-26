import { existsSync } from "node:fs";
import { resolve } from "node:path";

const DATA = resolve(import.meta.dirname, "../../../data");
const BUILT_WEB = resolve(import.meta.dirname, "../../web/dist");

export type Config = {
  port: number; host: string; databaseUrl: string; publicUrl: string; secret: string;
  signUp: "first" | "open"; trustProxy: boolean; webRoot: string | null; dataDir: string; snapshotSeconds: number;
};

export const readConfig = (env: NodeJS.ProcessEnv): Config => {
  const need = (name: string) => {
    const value = env[name];
    if (!value) throw new Error(`Set ${name}. See the README for an example.`);
    return value;
  };
  const secret = need("AUTH_SECRET");
  if (secret.length < 32) throw new Error("AUTH_SECRET needs at least 32 characters.");
  return {
    port: Number(env.PORT ?? 3000), host: env.HOST ?? "127.0.0.1", databaseUrl: need("DATABASE_URL"),
    publicUrl: new URL(need("PUBLIC_URL")).origin, secret,
    signUp: env.SIGN_UP === "open" ? "open" : "first", trustProxy: env.TRUST_PROXY === "true", webRoot: env.WEB_ROOT ? resolve(env.WEB_ROOT) : existsSync(BUILT_WEB) ? BUILT_WEB : null,
    dataDir: env.DATA_DIR ? resolve(env.DATA_DIR) : DATA, snapshotSeconds: Number(env.SNAPSHOT_SECONDS ?? 30),
  };
};
