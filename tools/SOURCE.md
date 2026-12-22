tools/app-validator.cjs is built from shared/app-validator in the Skills IL monorepo, not edited here.

source commit: 397c9b35
built with: npm run build, then esbuild 0.27.3 dist/cli.js --bundle --minify --platform=node --target=node22 --format=cjs
sha256: 6b5fe0f9d146120a7d0a6afccacacc9e796a6fbb78c59dd48835e2a395928a1d

Rebuild after any change to shared/app-validator, and update this file. The checks run uses this copy, so a drift means creators are checked against old rules.
