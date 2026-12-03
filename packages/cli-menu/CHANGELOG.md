# @gud/cli-menu

## 1.0.0-beta.8

### Patch Changes

- Updated dependencies [4a3b98f]
- Updated dependencies [352e5b2]
- Updated dependencies [e253819]
  - @gud/cli@1.0.0-beta.12

## 1.0.0-beta.7

### Minor Changes

- 7979a1b: Added a `? help` choice to the menus when the `help` plugin is present, which prints the help text for the command the menu belongs to, as if the help flag was passed. It's left out of menus that have their own `help` command and can be hidden with the new `showHelp: false` option. `commandPrompt()` accepts an `onHelp` callback, which shows the choice and is called when it's selected.

  Fixed the menu prompting for a subcommand when the help flag is passed (e.g., `cli foo --help`), so the help plugin prints the help text instead. The `enabled` predicate is now only called when a command requires a subcommand.

### Patch Changes

- Updated dependencies [280393e]
  - @gud/cli@1.0.0-beta.11

## 1.0.0-beta.6

### Patch Changes

- Updated dependencies [a7d33a8]
  - @gud/cli@1.0.0-beta.10

## 1.0.0-beta.5

### Patch Changes

- dbb1db9: Patched package.json types and corrected license field.
- Updated dependencies [ff2ce10]
- Updated dependencies [dbb1db9]
  - @gud/cli@1.0.0-beta.7

## 1.0.0-beta.4

### Patch Changes

- aec0bcb: Patched logger plugin to remove ANSI bold formatting syntax when logging to a file.
- fb0ee0e: Bumped deps.
- 44e598d: Fixed README heading.
- Updated dependencies [fb0ee0e]
  - @gud/cli@1.0.0-beta.6

## 1.0.0-beta.3

### Patch Changes

- 262b8a2: Improved `titleColors` type.
- Updated dependencies [60b73fa]
  - @gud/cli@1.0.0-beta.5

## 1.0.0-beta.2

### Patch Changes

- 13bd423: Bump deps
- Updated dependencies [613b97d]
- Updated dependencies [13bd423]
  - @gud/cli@1.0.0-beta.4

## 1.0.0-beta.1

### Patch Changes

- Updated dependencies [2cb1f23]
  - @gud/cli@1.0.0-beta.1

## 1.0.0-beta.0

### Major Changes

- 0175765: Initial release of updated packages.

### Patch Changes

- Updated dependencies [0175765]
  - @gud/cli@1.0.0-beta.0
