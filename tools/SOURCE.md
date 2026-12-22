tools/app-validator.cjs is built from shared/app-validator in the Skills IL monorepo, not edited here.

source commit: 02d27315
built with: npm run build, then esbuild 0.27.3 dist/cli.js --bundle --minify --platform=node --target=node22 --format=cjs
sha256: 6d813eb1faabbd81015b32545ea86aaf9ad9cc78dc43c3570cff1502f269ddba

Rebuild after any change to shared/app-validator, and update this file. The checks run uses this copy, so a drift means creators are checked against old rules.
