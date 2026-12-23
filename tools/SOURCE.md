tools/app-validator.cjs is built from shared/app-validator in the Skills IL monorepo, not edited here.

source commit: ebce7eac
built with: npm run build, then esbuild 0.27.3 dist/cli.js --bundle --minify --platform=node --target=node22 --format=cjs
sha256: 4dd9703c3900260b30f0128f96a2e1c4f45d4512efded31861b1bfdbe0fec76b

Rebuild after any change to shared/app-validator, and update this file. The checks run uses this copy, so a drift means creators are checked against old rules.
