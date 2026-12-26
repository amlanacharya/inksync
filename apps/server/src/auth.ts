import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { getMigrations } from "better-auth/db/migration";
import type { Config } from "./config.ts";
import type { Db } from "./database.ts";

export const CLIENT_IP = "x-inksync-client-ip";

export const createAuth = (db: Db, config: Config) =>
  betterAuth({
    appName: "InkSync", baseURL: config.publicUrl, secret: config.secret, database: db, trustedOrigins: [config.publicUrl],
    telemetry: { enabled: false },
    emailAndPassword: { enabled: true, minPasswordLength: 10 },
    rateLimit: { enabled: true, window: 60, max: 100, customRules: { "/sign-in/email": { window: 60, max: 10 }, "/sign-up/email": { window: 60, max: 10 } } },
    advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP] } },
    databaseHooks: {
      user: {
        create: {
          before: async () => {
            if (config.signUp === "open") return;
            const { rows } = await db.query(`select exists (select from "user") as taken`);
            if (rows[0].taken) throw new APIError("FORBIDDEN", { code: "SIGN_UP_CLOSED", message: "This server is not accepting new accounts." });
          },
        },
      },
    },
  });
export type Auth = ReturnType<typeof createAuth>;

export const migrateAuth = async (auth: Auth) => (await getMigrations(auth.options)).runMigrations();
