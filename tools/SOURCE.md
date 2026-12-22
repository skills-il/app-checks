tools/app-validator.cjs is built from shared/app-validator in the Skills IL monorepo, not edited here.

source commit: fb4bd5cd
built with: npm run build, then esbuild 0.27.3 dist/cli.js --bundle --minify --platform=node --target=node22 --format=cjs
sha256: 37938017dc5216d07940ac9ad5ac1051a4f44c381fcec82305783f56cda4cdbc

Rebuild after any change to shared/app-validator, and update this file. The checks run uses this copy, so a drift means creators are checked against old rules.
