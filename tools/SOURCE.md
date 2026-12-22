tools/app-validator.cjs is built from shared/app-validator in the Skills IL monorepo, not edited here.

source commit: 877d1003
built with: npm run build, then esbuild 0.27.3 dist/cli.js --bundle --minify --platform=node --target=node22 --format=cjs
sha256: 0b9c664dc34cc486408fec1db953a89f60f134d9750ec5347eccf1d85b8ea2a8

Rebuild after any change to shared/app-validator, and update this file. The checks run uses this copy, so a drift means creators are checked against old rules.
