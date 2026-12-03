# Gud CLI Command Menu Plugin

[![GitHub](https://img.shields.io/badge/ryangoree%2Fgud--cli--menu-151b23?logo=github)](https://github.com/ryangoree/gud-cli/tree/main/packages/cli-menu)
[![NPM
Version](https://img.shields.io/badge/%40gud%2Fcli--menu-cb3837?logo=npm)](https://npmjs.com/package/@gud/cli-menu)
[![License:
Apache-2.0](https://img.shields.io/badge/Apache%202.0-23454d?logo=apache)](./LICENSE)

A [Gud CLI](https://github.com/ryangoree/gud-cli) plugin that
prompts the user to select a subcommand when required.

```sh
npm install @gud/cli-menu
```

```ts
import { run } from "@gud/cli";
import { menu } from "@gud/cli-menu";

run({
  plugins: [
    menu({
      title: "Foo CLI",
      titleColors: ["#D89DFF", "#519BFF"],
    }),
  ],
});
```

![Title menu](./assets/opening-menu.png)

After the user selects a subcommand, the command will be resolved and if it also
requires a subcommand, the user will be prompted again, but this time can also
select `↩ back` to go back to the previous menu. This will continue until the
user has selected all required subcommands.

![Submenu](./assets/submenu.png)

## Help

If the CLI also uses the `help` plugin from `@gud/cli`, each menu gets a `?
help` choice. Selecting it prints the help text for the command the menu belongs
to, just like passing `--help`. In the opening menu, that's the help for the CLI
itself. The choice is left out of any menu that has its own `help` command. To
hide it, pass `showHelp: false`.

```ts
run({
  plugins: [
    help(),
    menu({
      showHelp: false,
    }),
  ],
});
```

When the help flag is passed (e.g., `cli foo --help`), the menu doesn't prompt
for a subcommand, so the help plugin can print the help text.
