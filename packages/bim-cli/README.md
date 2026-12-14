# Mutiny command-line model files

Run `node packages/bim-cli/bin/mutiny.mjs help` from the repository to see
the commands.

## Sign in to a remote host

Use the same binary for local files and remote models. The examples below
use `mutiny` for `node packages/bim-cli/bin/mutiny.mjs`.

```sh
mutiny auth login
mutiny auth status
mutiny model list --json
mutiny info --model "$MODEL"
mutiny query --model "$MODEL" --kind wall --limit 20
mutiny check --model "$MODEL" --json
mutiny auth logout
```

Browser sign-in grants read access to the models available to your account.
Add `--model "$MODEL"` to login to limit it to one model. Use a model ID
from the list or a link such as `https://app.mutinybim.com/m/<id>`.
The list shows your account role. Your CLI grant can be narrower.
Remote checks report model invariants and exit 1 on issues. Local rulesets,
IFC exports and sheet rendering still use files.

The default host is `https://app.mutinybim.com`. To use a compatible
self-hosted instance, set `MUTINYBIM_SERVER` or pass `--server <origin>`
on each call. It must serve the web app's OAuth endpoints, `/cli/account`
and `/mcp` over HTTPS (HTTP works on loopback). A standalone sync socket
does not implement this contract. Local `mutiny info building.model.json`
and `run --model building.model.json` stay offline.

The CLI uses PKCE and a temporary loopback callback. It stores each host's
login in the OS credential store. Access tokens last one hour. Refresh
tokens rotate and expire after 30 days of inactivity. Sign out before
changing the grant. Logout removes the saved credentials and requests
revocation. You can also revoke a grant on the Connect an assistant page.

### Propose a script change

Choose an existing proposal or private option. Use the copy ID after the
tilde as `BRANCH`. The script runs on the host.

```sh
mutiny auth login --model "$MODEL" --branch "$BRANCH"
mutiny run change.ts --model "$MODEL" --branch "$BRANCH"
mutiny run change.ts --model "$MODEL" --branch "$BRANCH" --apply
```

The last command checks and previews again, then requests human approval
on the host. If approval is still pending when the CLI returns, review it
in the browser and retry the same command. A changed revision or output
needs fresh approval. This grant cannot edit Main, merge, issue, save
library items or publish files.

### Delegate a short task

`mutiny auth token --model "$MODEL"` opens a separate browser consent
and writes only the one-hour access token to a pipe. Add `--branch` to
request proposal access. Send the output directly to a trusted secret
store. Do not log it. The command does not replace the saved login.
Supply that token as `MUTINYBIM_TOKEN` in the worker. For another host,
also set `MUTINYBIM_SERVER`. The worker does not refresh the grant or
fall back to interactive credentials. Use a separate OS account or
isolated worker to keep delegated processes away from your personal login.

## Export a quantity handoff from a saved revision

```sh
node packages/bim-cli/bin/mutiny.mjs export quantities saved.model.json --sheet Q-101 --schedule lower-wall-quantities --revision 1 --out handoff.zip
```

Name the saved sheet and a native class-list takeoff view placed on it. The
command requires the revision you expect. Use `--snapshot-sha256` when you
also have the canonical saved model digest. It refuses to overwrite an existing
package or to print a takeoff that extends past the drawing area.

- `quantities.xlsx` has the schedule as printed, numeric native quantities
  with their units and measured basis, and the contributing element IDs.
- `drawing.pdf` is the complete selected sheet. Scoping the takeoff doesn't
  remove geometry, notes, or other views from that sheet.
- `report.json` records the same rows, the actual contributors, exclusions
  and the snapshot identity. `receipt.json` records the exact size and
  SHA-256 of each artifact.

This is a local estimating handoff, not an issued drawing. Procurement-only
items and PDF measurements are not model quantities. The scope is the selected
schedule's native items and visible quantity columns, not all quantities on the
sheet. Schedules that include linked model rows and sheets requiring
host-supplied image bytes aren't supported by this command.

To try it with synthetic data:

```sh
node packages/bim-cli/bin/mutiny.mjs new test.model.json
node packages/bim-cli/bin/mutiny.mjs run packages/bim-cli/__tests__/fixtures/quantity-package.ts --model test.model.json --apply
node packages/bim-cli/bin/mutiny.mjs export quantities test.model.json --sheet Q-101 --schedule lower-wall-quantities --revision 1 --out test-handoff.zip
python packages/bim-cli/__tests__/fixtures/verify-quantity-package.py test-handoff.zip 5.432
```

The last step is an optional independent verification with OpenPyXL and
PyMuPDF. It reads the workbook and the PDF back and checks them against the
fixture's known dimensions and the recorded hashes.
