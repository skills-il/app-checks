tools/app-validator.cjs is built from shared/app-validator in the Skills IL monorepo, not edited here.

source commit: c699f53b
built with: npm run build, then esbuild 0.27.3 dist/cli.js --bundle --minify --platform=node --target=node22 --format=cjs
sha256: a276b1312fe88f9df4443c7f41054950602be8ea7e658d691e010e69b6fa1049

Rebuild after any change to shared/app-validator, and update this file. The checks run uses this copy, so a drift means creators are checked against old rules.
