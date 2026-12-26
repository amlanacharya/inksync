import { readConfig } from "./config.ts";
import { createApp } from "./app.ts";

const config = readConfig(process.env);
const { app } = await createApp(config);
await app.listen({ port: config.port, host: config.host });
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { void app.close().then(() => process.exit(0)); });
