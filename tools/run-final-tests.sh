#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
node tools/worker-final-test.mjs
node tools/worker-extra-test.mjs
node tools/node-final-test.mjs
node tools/final-ui-test.mjs
python3 tools/finalize.py pack
