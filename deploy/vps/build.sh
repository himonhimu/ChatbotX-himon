#!/bin/sh
# Builds the three apps for production. Run from anywhere:
#
#   sh deploy/vps/build.sh
#
# Used for the first install and again after every `git pull`.

set -eu

cd "$(dirname "$0")/../.."

# Keeps the Next.js build inside ~4 GB of heap on small servers.
export NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=4096"

pnpm turbo run build \
  --filter=builder --filter=worker --filter=javascript-executor

# The standalone server does not include browser assets — copy them next to it.
standalone=apps/builder/.next/standalone/apps/builder
rm -rf "$standalone/.next/static" "$standalone/public"
cp -R apps/builder/.next/static "$standalone/.next/static"
cp -R apps/builder/public "$standalone/public"

echo "Build finished."
