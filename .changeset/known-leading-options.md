---
"@gud/cli": patch
---

Fixed the values of run-level, plugin, and parent command options being resolved as subcommand names (e.g., `cli app --env dev start` looking for a `dev` command) when they follow a command. `context.resolveCommand()` now passes the context's options config to the resolve function as `optionsConfig`, and `resolveCommand()` and `prepareResolvedCommand()` accept it.
