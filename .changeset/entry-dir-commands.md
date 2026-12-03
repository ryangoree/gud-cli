---
"@gud/cli": major
---

Changed the default `commandsDir` of `run()` to only the `commands` directory next to the entry file (`process.argv[1]`, following symlinks), found without reading the stack, which also fixes it not being found under Bun. A `commands` directory in the current working directory is no longer used, so a CLI that relied on it must pass `commandsDir`. `resolveDefaultCommandsDir()` no longer takes a `callerDepth`, and `getCallerPath()` is removed.
