# Release Replay

Release Replay tests documented CLI behavior against two npm package archives. It installs each archive in a separate temporary consumer project, runs the same README contracts, and reports the first version that breaks each expectation.

[GitHub Actions demo](https://github.com/mertacar-git/release-replay/actions/workflows/ci.yml)

## See a regression

Run `npm run demo` with Node.js 22 or newer and npm installed. The demo packs two versions of a small CLI and checks their JSON output.

```text
PASS  baseline 1.0.0 satisfies the documented JSON contract
REGRESSION  candidate 1.1.0 missing JSON field "items"
```

Both versions exit successfully. Version 1.1.0 changes the documented `items` field to `results`.

## Add a contract

Place a fenced `release-replay` block in the package README. The `bin` field names a Node.js executable declared in the package manifest. The tool passes `args` directly as arguments.

```release-replay
{
  "name": "Inventory JSON includes items",
  "bin": "inventory",
  "args": ["--json"],
  "expect": { "exitCode": 0, "json": { "items": ["lamp"] } }
}
```

`exitCode` defaults to 0. Use `stdoutIncludes` to check literal text. The `json` expectation checks the specified top-level fields and compares their values exactly. Extra top-level fields are allowed. Contract names must be unique within each Markdown file.

## Run the CLI

From a clone of Release Replay, pass two local `.tgz` files and the consumer documentation to check.

```sh
node cli.mjs --baseline previous.tgz --candidate next.tgz --readme path/to/README.md
```

Use `--json` for a structured report. Exit code 0 means every contract passed, 1 means at least one contract failed, and 2 means setup failed. A contract that already fails against the baseline is identified separately in the report.

## Add the GitHub Action

Run the action in your package workflow after your normal build. The example packs a published version and the local candidate, then sends both archives to Release Replay. Replace `your-package@1.0.0` with the released version you support.

```yaml
name: Verify release documentation
on: pull_request
permissions:
  contents: read

jobs:
  replay:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - run: npm ci
      - run: npm run build --if-present
      - shell: bash
        run: |
          mkdir -p "$RUNNER_TEMP/replay-baseline" "$RUNNER_TEMP/replay-candidate"
          npm pack your-package@1.0.0 --pack-destination "$RUNNER_TEMP/replay-baseline"
          npm pack --pack-destination "$RUNNER_TEMP/replay-candidate"
          mv "$RUNNER_TEMP/replay-baseline/"*.tgz "$RUNNER_TEMP/baseline.tgz"
          mv "$RUNNER_TEMP/replay-candidate/"*.tgz "$RUNNER_TEMP/candidate.tgz"
      - uses: mertacar-git/release-replay@v0.1.0
        with:
          baseline: ${{ runner.temp }}/baseline.tgz
          candidate: ${{ runner.temp }}/candidate.tgz
          readme: README.md
```

The action writes a job summary with the README line and the failing expectation. Use an ordinary test runner without deployment credentials. Release Replay runs the bin code under the runner's account with a ten-second limit per contract. Package installations skip npm lifecycle scripts. Packages with dependencies may require npm registry access.

This repository uses the action to verify [its own CLI help](docs/cli-contract.md) against the published v0.1.0 archive on pull requests.

## Development

```sh
npm test
npm run demo
```

The project uses Node.js core modules and ships under the [MIT License](LICENSE).
