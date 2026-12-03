---
"@gud/cli": patch
---

Fixed run-level and plugin options before the first command being rejected (e.g., `cli -e dev app start` throwing `Unknown option "-e"`). `resolveCommand()` now removes leading options in its `optionsConfig` before the command name. Unknown leading options are still rejected.
