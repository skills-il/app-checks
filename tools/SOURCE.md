tools/app-validator.cjs is built from shared/app-validator in the Skills IL monorepo, not edited here.

source commit: 8b1e6195
built with: npm run build, then esbuild 0.27.3 dist/cli.js --bundle --minify --platform=node --target=node22 --format=cjs
sha256: 058ede0cf765e568dfb3516adf5b0997f6c4b95e73ef3fe639751fcbec57708e

Rebuild after any change to shared/app-validator, and update this file. The checks run uses this copy, so a drift means creators are checked against old rules.
