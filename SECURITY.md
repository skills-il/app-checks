# Security

Report a vulnerability privately to security@agentskills.co.il, or through GitHub's private
vulnerability reporting on this repository. Please do not open a public issue.

This repository holds no secrets. The two places that matter:

- `check.yml` runs App code in the `build` job. That job has no permissions, no token and no
  secrets. Only the `report` job can mint an OIDC token, and it runs code from this repository alone.
- Anything that changes which job can request `id-token: write`, or that puts an event value into a
  `run:` line, needs a review from a maintainer.
