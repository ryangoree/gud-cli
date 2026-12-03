---
"@gud/cli-menu": minor
---

Added a `? help` choice to the menus when the `help` plugin is present, which prints the help text for the command the menu belongs to, as if the help flag was passed. It's left out of menus that have their own `help` command and can be hidden with the new `showHelp: false` option. `commandPrompt()` accepts an `onHelp` callback, which shows the choice and is called when it's selected.
