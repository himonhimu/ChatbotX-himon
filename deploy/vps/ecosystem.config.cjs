// pm2 process list for a single-VPS install (see docs/deploy/vps.md).
//
//   pm2 start deploy/vps/ecosystem.config.cjs
//
// Every process gets the variables from the repo's root .env. pm2 reads this
// file when it starts or reloads the apps, so after editing .env run:
//
//   pm2 reload deploy/vps/ecosystem.config.cjs --update-env

"use strict"

const { readFileSync } = require("node:fs")
const { join, resolve } = require("node:path")
const { parseEnv } = require("node:util")

const root = resolve(__dirname, "../..")
const fileEnv = parseEnv(readFileSync(join(root, ".env"), "utf8"))

const standalone = join(root, "apps/builder/.next/standalone")

const app = (name, options) => ({
  name,
  autorestart: true,
  max_restarts: 20,
  restart_delay: 3000,
  time: true,
  ...options,
  env: { ...fileEnv, NODE_ENV: "production", ...options.env },
})

module.exports = {
  apps: [
    // Web app (Next.js standalone build).
    app("builder", {
      cwd: standalone,
      script: "apps/builder/server.js",
      node_args: "--no-node-snapshot --enable-source-maps",
      env: { HOSTNAME: "127.0.0.1", PORT: "3123" },
    }),

    // All background workers (chat, AI, webhooks, schedules, …). The launcher
    // starts one node process per worker and exits if any of them dies, so
    // pm2 restarts the whole group together.
    app("worker", {
      cwd: root,
      script: "apps/worker/docker/rootfs/usr/local/bin/docker-entrypoint.sh",
      args: "worker all",
      interpreter: "sh",
      kill_timeout: 30_000,
      env: {
        WORKER_DIST_DIR: join(root, "apps/worker/dist"),
        NODE_BIN: process.execPath,
        // Optional extra node flags for every worker process, set in .env as
        // WORKER_NODE_OPTIONS. Leave it unset unless you have a reason: the 12
        // workers use ~500 MB each, and a heap cap of 384 MB
        // (--max-old-space-size=384) makes them crash while starting.
        NODE_OPTIONS: fileEnv.WORKER_NODE_OPTIONS || "",
      },
    }),

    // Realtime server (inbox live updates), reached through /ws on the proxy.
    app("realtime", {
      cwd: join(root, "apps/realtime"),
      script: "node_modules/.bin/partykit",
      args: "dev --port 1999",
      interpreter: "none",
    }),

    // Runs the JavaScript steps of flows in an isolated sandbox. Started as a
    // plain `node dist/index.mjs`: the entry file only boots when it is the
    // main script, which it is not under pm2's own node wrapper.
    app("javascript-executor", {
      cwd: join(root, "apps/javascript-executor"),
      script: process.execPath,
      args: "--no-node-snapshot --enable-source-maps dist/index.mjs",
      interpreter: "none",
      env: { HOST: "127.0.0.1", PORT: "3210" },
    }),
  ],
}
