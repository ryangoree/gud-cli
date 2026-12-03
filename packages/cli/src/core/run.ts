import { type Client, ClientError } from "#/core/client";
import type { ParseCommandFn } from "#/core/parse";
import { type ResolveCommandFn, resolveDefaultCommandsDir } from "#/core/resolve";
import { hideBin } from "#/utils/argv";
import { splitTokens } from "#/utils/tokens";
import { Context } from "./context";
import { CliError } from "./errors";
import { HookRegistry, type LifecycleHooks } from "./hooks";
import type { OptionsConfig } from "./options/options";
import type { Plugin } from "./plugin";

/**
 * Params for the {@linkcode run} function.
 * @group Run
 */
export interface RunParams {
  /**
   * The name of the CLI, used in help and usage messages. Defaults to the name
   * of the package.json `bin` entry for the executed script, or its file name.
   * @default getBinName()
   */
  name?: string;

  /**
   * The command string or array to be parsed and executed. If not provided, it
   * defaults to system arguments.
   */
  command?: string | string[];

  /**
   * The default command string to run if no command is provided.
   */
  defaultCommand?: string | string[];

  /**
   * A directory path containing command modules.
   * @default The "commands" directory next to the entry file.
   */
  commandsDir?: string;

  /**
   * Initial context or data to pass to commands during execution.
   */
  initialData?: unknown;

  /**
   * Options to include in the context.
   */
  options?: OptionsConfig;

  /**
   * An array of plugins that can modify or augment the behavior of commands.
   */
  plugins?: Plugin[];

  /**
   * The client instance to use for logging and user interaction.
   * @default new Client()
   */
  client?: Client;

  /**
   * An optional function to replace the default command resolver.
   */
  resolveFn?: ResolveCommandFn;

  /**
   * An optional function to replace the default command parser.
   */
  parseFn?: ParseCommandFn;

  /**
   * Optional lifecycle hooks to customize command execution.
   */
  hooks?: Partial<LifecycleHooks>;
}

/**
 * Run a command with optional plugins and dynamic command discovery.
 * @returns The result of the executed command.
 *
 * @example
 * run({
 *   defaultCommand: 'build',
 *   plugins: [help()]
 * });
 *
 * @remarks
 * If no commands directory is provided, this function uses the "commands"
 * directory next to the entry file the process was started with, after
 * following symlinks. For example, if the process is started with `node
 * dist/cli.js`, it uses "dist/commands".
 * @group Run
 */
export async function run({
  name,
  command = hideBin(process.argv),
  defaultCommand,
  commandsDir = resolveDefaultCommandsDir(),
  initialData,
  options,
  plugins,
  client,
  parseFn,
  resolveFn,
  hooks,
}: RunParams = {}) {
  let argv = toArgv(command);
  if ((!argv.length || argv[0]!.startsWith("-")) && defaultCommand) {
    argv = [...toArgv(defaultCommand), ...argv];
  }

  // create context
  const context = new Context({
    name,
    argv,
    commandsDir,
    options,
    plugins,
    hooks: new HookRegistry(hooks),
    client,
    parseFn,
    resolveFn,
  });

  // Intercept process exit events to ensure they're handled by the context.
  process.on("exit", context.exit);

  // Attempt to prepare and execute the command and return the result.
  try {
    await context.prepare();
    await context.execute(initialData);
    return context.result;
  } catch (error) {
    // simply return client errors since they're handled by the client
    if (error instanceof ClientError) return error;
    if (error instanceof CliError) throw error;
    throw new CliError(error);
  }
}

function toArgv(command: string | string[]): string[] {
  return typeof command === "string" ? splitTokens(command) : command;
}
