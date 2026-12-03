---
"@gud/cli": patch
---

Fixed the `node:fs` mock from `@gud/cli/testing` returning a `Set` instead of an array from `readdirSync()` for mocked command directories, which broke getting help text for them.
