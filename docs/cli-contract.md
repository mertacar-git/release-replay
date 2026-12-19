# CLI help contract

Run `release-replay --help` to see the input archives and supported options. The published release serves as the baseline for this contract.

```release-replay
{
  "name": "CLI help describes both archive arguments",
  "bin": "release-replay",
  "args": ["--help"],
  "expect": { "stdoutIncludes": "--baseline old.tgz --candidate new.tgz" }
}
```

```release-replay
{
  "name": "CLI help describes structured output",
  "bin": "release-replay",
  "args": ["-h"],
  "expect": { "stdoutIncludes": "[--json]" }
}
```
