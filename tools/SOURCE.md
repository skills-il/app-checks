tools/app-validator.cjs is built from shared/app-validator in the Skills IL monorepo, not edited here.

source commit: 6467b513
built with: esbuild 0.27.3, --bundle --minify --platform=node --target=node22 --format=cjs
sha256: 699edd892434eee7a534f253d8d3da833ba7fc09073a5eae8d5dd4ad7cc9b1d5

Rebuild after any change to shared/app-validator, and update this file. The checks run uses this copy, so a drift means creators are checked against old rules.
