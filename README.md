# app-checks

Automated checks for Apps submitted to the Skills IL Apps marketplace (agentskills.co.il/apps),
and the weekly health check of their Live demos. Nothing here approves an App: a person does,
after reading these results.

## What runs

**`check.yml`**, started by the Skills IL backend for each submitted App version:

| Job | Runs App code | Permissions | Does |
|---|---|---|---|
| `validate` | no | none | Fetches the App at the pinned commit by repository ID, runs the App validator, gitleaks and `npm audit` (from the lockfile, nothing installed) |
| `build` | yes | none, in a container | Lists install-time scripts, installs with `--ignore-scripts`, runs `next build` |
| `report` | no | `id-token: write` | Reads the two results as data, rebuilds them from known fields, posts them to the backend with a GitHub Actions OIDC token |

The validate result is accepted only if its hash matches the one the `validate` job published as
a job output, so the `build` job can not substitute it. gitleaks runs with our config only (the
App's own config and ignore files are removed), and `npm audit` runs on copies of the two
manifests in a clean folder, so an App `.npmrc` has no effect. A result the `build` job writes can
describe only the build: the report job never lets it change
another check, and anything missing or malformed is reported as `error`, never as a pass. The
backend then adds its own checks (prompt injection, legal wording, overlap, scorecard).

**`demo-health.yml`**, weekly on Mondays, for the sites named in the `DEMO_HEALTH_TARGETS` repository
variable (a JSON list, dev only when unset): loads each live demo once at 1440x900, compares it with
the screenshot approved with the App, and reports `ok`, `diff` (more than 15% of pixels changed)
or `fail` (did not load). Pages load in a `browse` job with no permissions; a separate `report`
job, which never opens a page, posts the results. The backend swaps a demo for its screenshot after two failures in a row
or one large difference, and tells the right person. Nothing here pauses an App.

## Which site

One repository serves both sites. The dispatch says `target: dev` or `target: prod`, and the
report goes to `https://api-dev.agentskills.co.il` or `https://api.agentskills.co.il`. Any other
value is refused; the workflow never posts to an address taken from the payload.

## Things that must not change without the backend

- The file names `check.yml` and `demo-health.yml`, and the default branch `main`. The backend
  accepts reports only from these workflow paths on `main`.
- The OIDC audiences `agentskills.co.il/app-checks` and `agentskills.co.il/app-demo-health`.
- The report shape. The backend refuses unknown fields.

## The validator

`tools/app-validator.cjs` is a build of the Skills IL App validator, not edited here. See
`tools/SOURCE.md` for the commit it came from and its hash; CI fails if the file and the recorded
hash disagree.

## Tests

```
npm test
```
