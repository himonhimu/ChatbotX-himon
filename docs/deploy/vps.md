# Run ChatbotX on your own VPS

A step-by-step guide for putting this project on one Linux server with your own
domain and HTTPS. Follow the steps in order; each one ends with a way to check
it worked.

**What you end up with**

| Piece | How it runs | Port (local only) |
| --- | --- | --- |
| Web app (builder) | pm2 | 3123 |
| Background workers | pm2 | — |
| Realtime server | pm2 | 1999 |
| JavaScript executor | pm2 | 3210 |
| PostgreSQL, Redis, file storage | Docker | 5432, 6379, 9000 |
| HTTPS for your domain — aaPanel's Nginx, or Caddy without a panel | system service | 80, 443 |

Only ports 80 and 443 are open to the internet; the firewall in step 1 and
the local-only Docker ports keep everything else private.

The config files this guide uses are in [`deploy/vps/`](../../deploy/vps/).

---

## Using aaPanel? Read this first

aaPanel already runs Nginx on ports 80 and 443 and manages the firewall and
SSL certificates, so four things change. Each affected step repeats this.

| Step | With aaPanel |
| --- | --- |
| 1 | **Do not run the `ufw` commands** — they would block the aaPanel login port. Manage ports in aaPanel → **Security** instead. |
| 2 | **Do not install Caddy** — it cannot start while Nginx holds ports 80/443. |
| 2 | aaPanel's own Node.js sets a global npm folder, so `npm install -g` lands in the panel's Node. Install Node 24 separately (see step 2). |
| 4 | If Redis or PostgreSQL is installed from the aaPanel App Store, either stop it or give the containers other ports (`POSTGRES_PORT=5433`, `REDIS_PORT=6380` in `deploy/vps/.env`, and the same ports in `DATABASE_URL` / `REDIS_URL`). |
| 8 | Use **Step 8 with aaPanel** (a website in the panel + pasted Nginx rules) instead of the Caddy step. |

You are usually logged in as `root` on an aaPanel server. That is fine: run
the commands as they are (the `sudo` in front does no harm). Use the panel's
**Terminal** or any SSH client.

In aaPanel → **Security**, only these ports should be open: SSH, 80, 443 and
the aaPanel login port. Never open 3123, 1999, 3210, 5432, 6379, 9000 or 9001.

## Before you start

1. **A server.** Ubuntu 24.04 (or 22.04), 64-bit.
   - Recommended: 4 vCPU, **16 GB RAM**, 80 GB SSD.
   - Measured on a real 4 vCPU / 8 GB Ubuntu server: the running apps need
     about 11 GB (the 12 worker processes take ~500 MB each), and the build
     peaks at about 13 GB. An 8 GB server works only with plenty of swap
     (step 1), and it is noticeably slower.
2. **A domain** (or sub-domain) whose DNS `A` record points to the server's IP.
   This guide uses `chat.example.com` — replace it everywhere.
3. **Your code on GitHub.** The server downloads the code with `git clone`, so
   anything not committed and pushed will not be there. On your computer:

   ```bash
   git status        # must show nothing left to commit
   git push
   ```

4. **Your current `.env`** open on your computer — you will copy two values
   from it in step 5 if you are moving existing data.

All commands below run on the server over SSH. Without a panel, use a normal
user that can use `sudo`; on aaPanel, `root` is fine.

---

## 1. Prepare the server

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl build-essential python3 ufw
```

Firewall — allow SSH and web traffic only. **Skip this block on aaPanel**
(use aaPanel → Security; see the top of this guide):

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp
sudo ufw enable
```

Only if the server has less than 16 GB RAM, add 14 GB of swap:

```bash
sudo fallocate -l 14G /swapfile-chatbotx && sudo chmod 600 /swapfile-chatbotx
sudo mkswap /swapfile-chatbotx && sudo swapon /swapfile-chatbotx
echo '/swapfile-chatbotx none swap sw 0 0' | sudo tee -a /etc/fstab
```

**Check:** `sudo ufw status` lists OpenSSH, 80 and 443 (on aaPanel: the
Security page lists only SSH, 80, 443 and the panel port).

## 2. Install Docker, Node.js 24, pnpm and pm2 (plus Caddy without a panel)

**On aaPanel, leave out the last block (`# Caddy`).** If Docker is already
installed from the aaPanel App Store, leave out the `# Docker` block too.

```bash
# Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER

# Node.js 24
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs

# pnpm (the version pinned by the project) and pm2
sudo corepack enable
sudo npm install -g pm2

# Caddy — NOT on aaPanel
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy
```

Log out and back in so the `docker` group applies.

**Check:** `node -v` prints `v24.…`, and `docker ps` works without `sudo`.

**On aaPanel with Node.js installed from the panel:** keep the panel's Node
and put Node 24 in its own folder instead of the `# Node.js 24` and `# pnpm`
blocks above:

```bash
cd /tmp
V=$(curl -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt | grep -o 'node-v24[0-9.]*-linux-x64.tar.xz' | head -1)
curl -fsSLO https://nodejs.org/dist/latest-v24.x/$V
sudo mkdir -p /opt/node24 && sudo tar -xJf $V -C /opt/node24 --strip-components=1
export PATH=/opt/node24/bin:$PATH
npm install -g --prefix /opt/node24 --registry=https://registry.npmjs.org/ pnpm@10.33.2 pm2
```

Run `export PATH=/opt/node24/bin:$PATH` again in every new terminal before
any `pnpm` or `pm2` command in this guide.

## 3. Download the code

```bash
cd ~
git clone https://github.com/<your-github-user>/<your-repo>.git chatbotx
cd ~/chatbotx
```

Every later command assumes you are in `~/chatbotx`.

## 4. Start the database, Redis and file storage

**On aaPanel:** if Redis or PostgreSQL is installed from the App Store, stop it
first (App Store → the app → Stop). Check that the ports are free — this must
print nothing:

```bash
sudo ss -ltnp | grep -E ':(5432|6379|9000|9001)\s'
```

Create the passwords file:

```bash
echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"    >  deploy/vps/.env
echo "S3_SECRET_ACCESS_KEY=$(openssl rand -hex 24)" >> deploy/vps/.env
cat deploy/vps/.env      # keep this window open, you need both values next
```

Start the containers:

```bash
docker compose -f deploy/vps/docker-compose.yml up -d
```

**Check:** `docker compose -f deploy/vps/docker-compose.yml ps` shows
`postgres`, `redis` and `filesystem` as `healthy` (give it a minute).
`filesystem-init` runs once and exits — that is expected.

## 5. Create the app's `.env`

```bash
cp .env.example .env
nano .env
```

Set these lines (leave the rest as they are):

```ini
NEXT_PUBLIC_EDITION=community
PLATFORM_ADMIN_EMAIL=demo@example.com

BETTER_AUTH_URL=https://chat.example.com
NEXT_PUBLIC_BUILDER_URL=https://chat.example.com

BETTER_AUTH_SECRET=<see below>
ENCRYPTION_KEY=<see below>
REALTIME_BROADCAST_SECRET=<openssl rand -hex 32>
JAVASCRIPT_EXECUTOR_TOKEN=<openssl rand -hex 32>

DATABASE_URL=postgresql://chatbotx:<POSTGRES_PASSWORD from step 4>@localhost:5432/chatbotx?schema=public
REDIS_URL=redis://localhost:6379

S3_ACCESS_KEY_ID=chatbotx
S3_SECRET_ACCESS_KEY=<S3_SECRET_ACCESS_KEY from step 4>
S3_BUCKET=chatbotx
S3_ENDPOINT=http://localhost:9000

JAVASCRIPT_EXECUTOR_URL=http://127.0.0.1:3210

SMTP_SERVER=smtp://<user>:<password>@<your-smtp-host>:587
SMTP_FROM=no-reply@example.com
```

Notes:

- `PLATFORM_ADMIN_EMAIL` is the login that gets the `/admin` area. Start with
  `demo@example.com` (the starter login from step 6) so you can reach
  `/admin`; you can switch it to another account's email later.
- **`BETTER_AUTH_SECRET` and `ENCRYPTION_KEY`:**
  - *Moving your existing data to this server?* Copy both values from the
    `.env` on your computer, exactly. Connected channels (Messenger pages,
    tokens) are encrypted with `ENCRYPTION_KEY`; with a different key they
    cannot be read and every channel must be reconnected.
  - *Starting empty?* Generate new ones: `openssl rand -base64 32` for
    `BETTER_AUTH_SECRET`, `openssl rand -hex 32` for `ENCRYPTION_KEY`.
- **Keep `S3_ENDPOINT=http://localhost:9000` exactly like that.** Browser
  uploads depend on it (see [How uploads work](#how-uploads-work)).
- `SMTP_*` is only needed for emails (password reset, invitations). The app
  runs without a working SMTP server; those emails just will not arrive.
- If your old `.env` has other lines you added yourself (for example
  `MESSENGER_OAUTH_EXCLUDED_SCOPES`), copy them over too.

Protect the file:

```bash
chmod 600 .env deploy/vps/.env
```

## 6. Install, build, and create the database tables

```bash
CI=true pnpm install --frozen-lockfile
sh deploy/vps/build.sh
pnpm --filter @chatbotx.io/database db:setup
```

- The build takes roughly 5–10 minutes.
- `db:setup` creates all tables and adds a starter login:
  **`demo@example.com` / `Demo@1234`**. You will change or replace it in
  step 10.

**Check:** the build ends with `Build finished.` and `db:setup` ends without
an error.

## 7. Start the apps

```bash
pm2 start deploy/vps/ecosystem.config.cjs
pm2 save
pm2 startup      # prints one command starting with "sudo" — copy and run it
```

`pm2 save` + `pm2 startup` make the apps come back after a reboot.

**Check:**

```bash
pm2 status                              # builder, worker, realtime, javascript-executor: online
curl -s http://127.0.0.1:3123/api/health   # {"status":"healthy",...}
```

If something is not `online`, read its log: `pm2 logs worker --lines 100`
(use the name from `pm2 status`).

## 8. Turn on HTTPS with your domain

Two versions — do only one. On aaPanel, jump to
[Step 8 with aaPanel](#step-8-with-aapanel-nginx).

### Step 8 without a panel (Caddy)

```bash
sudo cp deploy/vps/Caddyfile /etc/caddy/Caddyfile
sudo sed -i 's/chat.example.com/YOUR.DOMAIN.HERE/' /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Caddy fetches the certificate by itself. This only works once the domain's DNS
already points at this server.

**Check:** open `https://chat.example.com` in a browser — you get the sign-in
page with a valid padlock.

### Step 8 with aaPanel (Nginx)

Button names differ slightly between aaPanel versions; the order of work is
the same.

1. **Create the website.** aaPanel → **Website** → **Add site**. Enter your
   domain, choose **Static** for PHP version, no database, no FTP.
2. **Turn on SSL.** Click the site → **SSL** → **Let's Encrypt** → select the
   domain → apply. Then switch on **Force HTTPS**.
3. **Open the site's config.** Click the site → **Config** (the Nginx config
   file of this site).
4. **Delete the panel's two static-file blocks.** They would try to serve the
   app's scripts and styles from an empty folder. Remove both of these blocks
   completely, from `location` to the closing `}`:

   ```nginx
   location ~ .*\.(gif|jpg|jpeg|png|bmp|swf)$
   {
       expires      30d;
       ...
   }

   location ~ .*\.(js|css)?$
   {
       expires      12h;
       ...
   }
   ```

5. **Paste the ChatbotX rules.** Print them on the server and copy the output:

   ```bash
   cat ~/chatbotx/deploy/vps/nginx-aapanel.conf
   ```

   Paste it inside the `server { … }` block, just above the `access_log`
   line. Nothing in it needs editing.
6. **Save.** aaPanel checks the config and reloads Nginx. If it reports an
   error, nothing was applied — read the line number it names. The usual
   cause is a second `location /` block already present in the file; keep
   only the pasted one.

Do not also add a rule under the site's **Reverse proxy** tab — the pasted
rules replace it.

**Check:** open `https://chat.example.com` — you get the sign-in page with a
valid padlock, styled normally. A page of unstyled text means step 4 was
skipped.

## 9. Sign in

Sign in with `demo@example.com` / `Demo@1234`.

- **Starting empty:** open the user menu → **Change password** and set a real
  one now. This account is public knowledge until you do.
- **Moving existing data:** continue with step 10 — the restore replaces this
  account with your real ones.

## 10. Move your existing data (skip if starting empty)

On your **current** installation:

1. Go to `/admin/backup`.
2. Create a **Database backup** and a **File backup**.
3. They are saved in the folder `~/chatbotx-backups` on that machine, named
   `chatbotx-database-….jsonl.gz` and `chatbotx-files-….tar`.

Copy both files to the server (run on your computer):

```bash
ssh <user>@<server-ip> 'mkdir -p ~/chatbotx-backups'
scp ~/chatbotx-backups/chatbotx-database-*.jsonl.gz ~/chatbotx-backups/chatbotx-files-*.tar <user>@<server-ip>:~/chatbotx-backups/
```

On the **new** server, in the browser:

1. Open `https://chat.example.com/admin/backup`, signed in as
   `demo@example.com`.
2. The copied files appear in the lists. Restore the **database** first, then
   the **files**.
3. Sign out and sign in with your real account. The demo login is gone —
   your old users and passwords are back.
4. If the admin account on your old installation was not `demo@example.com`,
   set `PLATFORM_ADMIN_EMAIL` in `.env` to that email and run
   `pm2 reload deploy/vps/ecosystem.config.cjs --update-env`.

Restoring replaces everything in the new database. Do it before anyone starts
using the new server.

## 11. Point Facebook (and other channels) at the new address

Skip this if the server uses the **same domain** your installation already
used — then nothing changes on Facebook's side; you only moved the DNS.

With a new domain, in your Meta app (developers.facebook.com):

- **App domains / Site URL:** `chat.example.com`
- **Valid OAuth redirect URIs:**
  - `https://chat.example.com/api/auth/callback/facebook`
  - `https://chat.example.com/integrations/messenger/callback`
  - (and `/integrations/instagram/callback`, `/integrations/whatsapp/callback`
    if you use them)
- **Webhook callback URL:** `https://chat.example.com/integrations/messenger/webhook`

Then send a test message to a connected Page and confirm it shows up in the
inbox. If it does not, reconnect that channel from **Settings → Channels**.

---

## Updating to a newer version

On your computer: commit and `git push`. On the server:

```bash
cd ~/chatbotx
git pull
CI=true pnpm install --frozen-lockfile
sh deploy/vps/build.sh
pnpm --filter @chatbotx.io/database db:migrate
pm2 reload deploy/vps/ecosystem.config.cjs --update-env
```

Create a database backup at `/admin/backup` first. The site can respond with
errors while the build runs — do updates at a quiet time.

**On a server with less than 16 GB RAM**, stop the apps for the build or it
runs out of memory: `pm2 stop all` before `sh deploy/vps/build.sh`, and the
`pm2 reload …` line at the end starts them again. Expect 15–20 minutes of
downtime.

## Everyday commands

| I want to… | Command |
| --- | --- |
| See what is running | `pm2 status` |
| Read logs | `pm2 logs` or `pm2 logs builder --lines 200` |
| Restart everything | `pm2 restart all` |
| Apply a change in `.env` | `pm2 reload deploy/vps/ecosystem.config.cjs --update-env` |
| See the database/Redis/storage containers | `docker compose -f deploy/vps/docker-compose.yml ps` |
| Restart Caddy (no panel) | `sudo systemctl restart caddy` |
| Caddy logs (no panel) | `sudo journalctl -u caddy -n 100` |
| Restart Nginx (aaPanel) | aaPanel → App Store → Nginx → Restart |
| Nginx logs (aaPanel) | aaPanel → Website → the site → Logs |

## Backups

- Use `/admin/backup` regularly; files land in `~/chatbotx-backups` on the
  server. Copy them **off** the server (`scp`) — a backup that lives only on
  the same disk does not survive losing that disk.
- Keep a copy of `.env` somewhere safe. Without the same `ENCRYPTION_KEY`, a
  restored database cannot read its connected channels.

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| Build stops with `Killed` | Out of memory. Add swap (step 1) and run `sh deploy/vps/build.sh` again. |
| Browser shows a certificate error or Caddy cannot get a certificate | DNS does not point at this server yet, or ports 80/443 are closed. Check `sudo journalctl -u caddy -n 100`. |
| "Invalid origin" when signing in | `BETTER_AUTH_URL` / `NEXT_PUBLIC_BUILDER_URL` do not match the address in the browser (must include `https://`, no trailing slash). Fix `.env`, then reload pm2 with `--update-env`. |
| Inbox does not update until refresh | Realtime is not reachable. `pm2 status` must show `realtime` online and the proxy config (Caddyfile, or the site config in aaPanel) must still contain the `/ws/` block. |
| Images/attachments broken, or "Upload failed" | The `/storage/` block in the proxy config was changed or is missing, or `S3_ENDPOINT` is not `http://localhost:9000`. |
| aaPanel: sign-in page shows as plain unstyled text | The panel's two static-file blocks are still in the site config (step 8, point 4). |
| aaPanel: `docker compose up` says "address already in use" | Redis or PostgreSQL from the App Store is using the port. Stop it (step 4). |
| aaPanel: cannot open the panel after step 1 | The `ufw` commands were run. On the server: `sudo ufw allow <panel port>/tcp`. |
| Pages load but nothing is processed (no replies, no incoming messages) | `worker` is not online: `pm2 logs worker --lines 200`. |
| JavaScript steps in flows fail | `javascript-executor` is not online, or `JAVASCRIPT_EXECUTOR_TOKEN` is shorter than 32 characters. |
| Connected channels show errors after a restore | `ENCRYPTION_KEY` differs from the old installation. Put the old key in `.env` and reload, or reconnect the channels. |

## How uploads work

Useful to know before changing the proxy or moving storage elsewhere.

- Files are read through `https://<your-domain>/storage/<key>`; Caddy forwards
  that to the storage container as `/chatbotx/<key>` (Nginx on aaPanel does
  the same). Only keys under
  `public/` are readable without a signature.
- For an upload, the server signs a storage URL and hands the browser the
  same-origin form `/storage/<key>?<signature>`. The app only does that
  rewrite when `S3_ENDPOINT` is a local address, and the signature is valid
  only if storage sees the host it was signed for — which is why both proxy configs
  send `Host: localhost:9000`.
- The realtime server is reached the same way, through `/ws/` on your domain.
  The workers also post to it through the public address, so the server must
  be able to reach its own domain.

## What was and was not tested

Tested on the development machine (macOS), from a clean copy of the code:
the install, the production build, the web app / JavaScript executor /
realtime server / one worker started by pm2 from `ecosystem.config.cjs`, and
and both proxy configs — the Caddyfile and the Nginx rules in
`nginx-aapanel.conf` — for the app, realtime and storage routes, including
signed uploads through `/storage` (also with spaces and Bengali characters in
the file name).

Also done for real on an Ubuntu 24.04 server with aaPanel (4 vCPU, 8 GB):
steps 3–7 — the containers, install, build, `db:setup` and all apps running
under pm2 with start-on-boot.

Not tested: **the aaPanel website/SSL clicks in step 8** (the Nginx rules
were tested in a plain Nginx; the panel clicks are written from how aaPanel
normally works), the apt install commands in steps 1–2, and Caddy fetching a
real certificate. If a step fails on your server, the error text and
`pm2 logs` are the place to start.
