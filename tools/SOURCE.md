tools/app-validator.cjs is built from shared/app-validator in the Skills IL monorepo, not edited here.

source commit: d0ebb001
built with: esbuild 0.27.3, --bundle --minify --platform=node --target=node22 --format=cjs
sha256: 095f01e56d0aa42edb699fcca58ad016ec8fe4491e3cb9a9446bda60239a49fd

Rebuild after any change to shared/app-validator, and update this file. The checks run uses this copy, so a drift means creators are checked against old rules.
