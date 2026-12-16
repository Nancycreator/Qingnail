// Use the compiled Vinext Worker and public assets only. No Sites credentials,
// preview bindings or local database are copied into the external deployment.
import "./sites-env.mjs";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const action = process.argv[2] || "check";
if (!["check", "migrate", "deploy", "preview"].includes(action))
  throw Error("Expected check, preview, migrate or deploy.");
const remote = action === "migrate" || action === "deploy";
const database_id = remote
  ? process.env.QING_D1_ID
  : "00000000-0000-4000-8000-000000000000";
if (
  !database_id ||
  !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(database_id) ||
  (remote && database_id.startsWith("00000000-0000-"))
)
  throw Error("Set QING_D1_ID to the EU D1 database UUID.");
const name = process.env.QING_WORKER_NAME || "qingnail-booking";
if (!/^[a-z][a-z0-9-]{2,52}$/.test(name)) throw Error("Invalid Worker name.");
const configPath = "dist/server/qing-worker.json";
const { compatibility_date, compatibility_flags, main, rules } = JSON.parse(
  readFileSync("dist/server/wrangler.json"),
);
const config = {
  name,
  main,
  compatibility_date,
  compatibility_flags,
  rules,
  no_bundle: true,
  find_additional_modules: true,
  workers_dev: true,
  preview_urls: false,
  assets: { directory: "../client" },
  d1_databases: [
    {
      binding: "DB",
      database_name: name + "-eu",
      database_id,
      migrations_dir: "../../drizzle",
    },
  ],
};
writeFileSync(configPath, JSON.stringify(config, null, 2));
const run = (...args) =>
  execFileSync(
    process.execPath,
    ["node_modules/wrangler/bin/wrangler.js", ...args, "--config", configPath],
    { stdio: "inherit" },
  );
if (action === "check") run("deploy", "--dry-run");
if (action === "migrate") run("d1", "migrations", "apply", "DB", "--remote");
if (action === "deploy") run("deploy", "--keep-vars");
if (action === "preview") {
  const flags = ["--local", "--persist-to", ".wrangler/external-preview"];
  run("d1", "migrations", "apply", "DB", ...flags);
  run(
    "dev",
    "--ip",
    "127.0.0.1",
    "--port",
    "5174",
    "--inspector-port",
    "0",
    ...flags,
  );
}
