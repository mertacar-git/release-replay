# Demo package usage

Use `inventory --json` to retrieve the current items.

```release-replay
{
  "name": "Inventory JSON includes items",
  "bin": "inventory",
  "args": ["--json"],
  "expect": { "exitCode": 0, "json": { "items": ["lamp"] } }
}
```
