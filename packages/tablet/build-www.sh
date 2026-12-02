#!/bin/sh
# Assemble www/, the web files the tablet app carries: the Vifug web app built
# with its server inside the page (packages/web, vite.tablet.config.ts), the
# starting library (seed.db), and the shell's start page (connect.html).
set -eu
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/../web"
bun run reseed:local
bun run build:tablet
cd "$here"
rm -rf www
mkdir www
cp -R ../web/dist-tablet/. www/
cp start/connect.html www/connect.html
echo "www/ ready: $(du -sh www | cut -f1)"
