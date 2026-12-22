// Exercise the built Worker with a fresh local D1. No hosted URL is accepted.
import "./sites-env.mjs";
import { execFileSync, fork } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";

const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8"));
for (const suite of ["manual", "approval", "booking"]) {
  const state = mkdtempSync(join(tmpdir(), "qing-test-"));
  const cli = "./node_modules/wrangler/bin/wrangler.js";
  const flags = [
    "--config",
    "dist/server/wrangler.json",
    "--local",
    "--persist-to",
    state,
  ];
  const run = (args, env = process.env) =>
    execFileSync(process.execPath, args, { stdio: "inherit", env });

  let server;
  try {
    for (const { tag } of journal.entries) {
      run([
        cli,
        "d1",
        "execute",
        "DB",
        ...flags,
        "--file",
        "drizzle/" + tag + ".sql",
      ]);
    }
    server = fork(
      cli,
      [
        "dev",
        ...flags,
        "--ip",
        "127.0.0.1",
        "--port",
        "0",
        "--inspector-port",
        "0",
      ],
      {
        execArgv: [],
        stdio: ["ignore", "inherit", "inherit", "ipc"],
      },
    );
    const port = await new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(Error("Preview startup timed out")),
        60000,
      );
      server.once("exit", () => {
        clearTimeout(timeout);
        reject(Error("Preview exited before ready"));
      });
      server.on("message", (msg) => {
        const ready = typeof msg === "string" ? JSON.parse(msg) : msg;
        if (
          ready.event === "DEV_SERVER_READY" &&
          ready.ip === "127.0.0.1" &&
          ready.port > 0
        ) {
          clearTimeout(timeout);
          resolve(ready.port);
        }
      });
    });
    const env = { ...process.env, QING_TEST_PORT: String(port) };
    if (suite === "manual") {
      run(
        [
          "--test",
          "--test-concurrency=1",
          "scripts/manual.test.mjs",
          "scripts/e009.test.mjs",
        ],
        { ...env, QING_TEST_STATE: state },
      );
      continue;
    }
    if (suite === "approval") {
      run(
        [
          "--test",
          // The deadline fixture writes directly to the shared local D1 SQLite file.
          "--test-concurrency=1",
          "scripts/b002.test.mjs",
          "scripts/payment-mock.test.mjs",
          "scripts/google-calendar.test.mjs",
          "scripts/customer.test.mjs",
          "scripts/customer-mail.test.mjs",
          "scripts/merchant-recovery.test.mjs",
          "scripts/simple.test.mjs",
        ],
        {
          ...env,
          QING_TEST_STATE: state,
        },
      );
      continue;
    }
    run(
      [
        "--test",
        "scripts/b001.test.mjs",
        "scripts/b004.test.mjs",
        "scripts/day-plan.test.mjs",
      ],
      env,
    );
    run(["scripts/booking-test.mjs"], env);
  } finally {
    if (server && server.exitCode === null && server.signalCode === null) {
      const exited = once(server, "exit");
      server.kill("SIGTERM");
      await exited;
    }
    rmSync(state, { recursive: true, force: true });
  }
}
