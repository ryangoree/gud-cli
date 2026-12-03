---
"@gud/cli-menu": minor
---

Added a `? help` choice to the menus when the `help` plugin is present, which prints the help text for the command the menu belongs to, as if the help flag was passed. It's left out of menus that have their own `help` command and can be hidden with the new `showHelp: false` option. `commandPrompt()` accepts an `onHelp` callback, which shows the choice and is called when it's selected.

Fixed the menu prompting for a subcommand when the help flag is passed (e.g., `cli foo --help`), so the help plugin prints the help text instead. The `enabled` predicate is now only called when a command requires a subcommand.
