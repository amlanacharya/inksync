import { mkdirSync, writeFileSync } from "node:fs";
import { jsonSchemas } from "./content-model.ts";

const dir = "../docs/architecture/schemas";
mkdirSync(dir, { recursive: true });
for (const [name, schema] of Object.entries(jsonSchemas())) writeFileSync(`${dir}/${name}.schema.json`, JSON.stringify(schema, null, 2) + "\n");
