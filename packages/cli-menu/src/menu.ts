import type { Context, OptionValues, Plugin } from "@gud/cli";
import { commandPrompt } from "./command-prompt.js";

export interface MenuOptions {
  /**
   * The title to show in the prompt.
   */
  title?: string;

  /**
   * The colors to use for the title.
   * @default
   * ['#2EFFAF', '#0FC2C2']
   */
  titleColors?: [`#${string}`, `#${string}`];

  /**
   * The message to show when prompting the user to select a command.
   * @default "Choose a command"
   */
  message?: string;

  /**
   * Set to false to prevent showing the command module's `description` in the
   * choices.
   * @default true
   */
  showDescriptions?: boolean;

  /**
   * The max character length of the description. If the description goes past
   * this, it will be truncated with an ellipses.
   * @default 60
   */
  maxDescriptionLength?: number;

  /**
   * Whether the command menu is enabled. Can be a boolean or a predicate
   * function that determines whether the command menu should be shown. The
   * predicate will only be called if the conditions for showing the menu are
   * met.
   */
  enabled?: boolean | ((options: OptionValues) => Promise<boolean> | boolean);

  /**
   * Whether to add a `help` choice to the menus when the help plugin is
   * present. Selecting it prints the help text for the command the menu belongs
   * to, as if the help flag was passed. The choice is left out of any menu that
   * has its own `help` command.
   * @default true
   */
  showHelp?: boolean;
}

/**
 * The parts of the help plugin's metadata the menu uses.
 */
interface HelpPluginMeta {
  readonly helpFlags?: readonly string[];
}

/**
 * A Gud CLI plugin that:
 * 1. Prompts the user to choose a command or subcommand if required and not
 *    already provided.
 * 2. After a command is chosen, checks if it also needs a subcommand and
 *    displays a new prompt with an added '↩ back' option if so.
 * 4. Continues this process until all necessary subcommands are selected.
 *
 * Note: The '↩ back' option allows users to return to the previous menu at any
 * stage.
 */
export function menu({
  title,
  titleColors = ["#2EFFAF", "#0FC2C2"],
  message = "Choose a command",
  showDescriptions = true,
  maxDescriptionLength = 60,
  enabled,
  showHelp = true,
}: MenuOptions = {}): Plugin {
  return {
    name: "command-menu",
    version: "0.1.0",
    description: "Prompts the user to select a subcommand when a command requires one.",

    init: ({ hooks }) => {
      if (enabled === false) return;
      const isPermanentlyEnabled = enabled === true;
      const isEnabledFn = typeof enabled === "function" ? enabled : () => true;

      // Returns an `onHelp` callback for the prompt if the help choice should
      // be shown.
      function getOnHelp(context: Context) {
        if (!showHelp) return;
        const helpFlag = getHelpFlag(context);
        if (!helpFlag) return;
        // Setting the help plugin's first flag also sets its aliases.
        return () => context.setOptionValues({ [helpFlag]: true });
      }

      // Show the menu if the command string is empty
      hooks.on(
        "beforeResolve",
        async ({ commandString, commandsDir, context, addResolvedCommands, skip }) => {
          if (commandString.length) return;

          if (!isPermanentlyEnabled) {
            const parsed = await context.parseCommand();
            const isEnabled = await isEnabledFn(parsed.options);
            if (!isEnabled) return;
          }

          const selectedCommands = await commandPrompt({
            title,
            titleColors,
            message,
            showDescriptions,
            maxDescriptionLength,
            client: context.client,
            commandsDir,
            resolveFn: ({ commandString, commandsDir }) =>
              context.resolveCommand(commandString, commandsDir),
            onCancel: async () => {
              await context.exit();
            },
            onHelp: getOnHelp(context),
          });

          addResolvedCommands(selectedCommands);
          skip();
        },
      );

      // Show the menu if the last resolved command requires a subcommand
      hooks.on("afterResolve", async ({ context, resolvedCommands, addResolvedCommands }) => {
        const lastResolved = resolvedCommands[resolvedCommands.length - 1];

        if (!lastResolved?.command.requiresSubcommand) return;

        if (!isPermanentlyEnabled) {
          const parsed = await context.parseCommand();
          const isEnabled = await isEnabledFn(parsed.options);
          if (!isEnabled) return;
        }

        // Let the help plugin print the help text instead of prompting for a
        // subcommand.
        if (await isHelpRequested(context)) return;

        const selectedSubcommands = await commandPrompt({
          title,
          titleColors,
          commandsDir: lastResolved.subcommandsDir,
          message,
          showDescriptions,
          maxDescriptionLength,
          resolveFn: ({ commandString, commandsDir }) =>
            context.resolveCommand(commandString, commandsDir),
          onCancel: async () => {
            await context.exit();
          },
          onHelp: getOnHelp(context),
        });

        addResolvedCommands(selectedSubcommands);
      });
    },
  };
}

/**
 * Get the help plugin's first help flag if the plugin is present.
 */
function getHelpFlag(context: Context): string | undefined {
  return (context.plugins.help?.meta as HelpPluginMeta | undefined)?.helpFlags?.[0];
}

/**
 * Check whether help was requested, either with the help flag or by selecting
 * the help choice in a menu.
 */
async function isHelpRequested(context: Context): Promise<boolean> {
  const helpFlag = getHelpFlag(context);
  if (!helpFlag) return false;
  if (context.optionValues[helpFlag] === true) return true;
  const { options } = await context.parseCommand();
  return options[helpFlag] === true;
}
