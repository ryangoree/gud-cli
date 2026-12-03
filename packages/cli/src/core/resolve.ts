import { readdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  type CommandModule,
  passThroughCommand,
  passThroughHandler,
  validateCommandString,
} from "#/core/command";
import {
  CliError,
  type CliErrorOptions,
  CommandRequiredError,
  NotFoundError,
  UsageError,
} from "#/core/errors";
import type { OptionsConfig } from "#/core/options/options";
import {
  type ParseCommandFn,
  parseCommand,
  removeLeadingKnownOptions,
  removeLeadingOptions,
} from "#/core/parse";
import { formatFileName, parseFileName, removeFileExtension } from "#/utils/filename";
import { isDirectory, isFile } from "#/utils/fs";
import { joinTokens, splitTokens } from "#/utils/tokens";
import type { MaybePromise } from "#/utils/types";

/**
 * The default directory name for commands.
 */
export const DEFAULT_COMMANDS_DIR_NAME = "commands";

/**
 * An error indicating a command is missing a default export.
 * @group Errors
 */
export class MissingDefaultExportError extends CliError {
  constructor(token: string | number, path: string, options?: CliErrorOptions) {
    super(`Missing default export for command "${token}" at "${path}"`, {
      name: "MissingDefaultExportError",
      ...options,
    });
  }
}

/**
 * A function to resolve a command based on the provided command string and
 * directory path, returning the first matching command.
 * @group Resolve
 */
export type ResolveCommandFn = (options: ResolveCommandParams) => MaybePromise<ResolvedCommand>;

/**
 * Params that were parsed from the command string.
 * @group Resolve
 */
export type RouteParams = Record<string, string | string[]>;

/**
 * Object containing details about the resolved command, the path to the command
 * file, any parameters, and a function to resolve the next command, if any.
 * @group Resolve
 */
export interface ResolvedCommand {
  /**
   * The command object associated with the resolved command.
   */
  command: CommandModule;

  /**
   * The name of the resolved command.
   */
  commandName: string;

  /**
   * The path to the resolved command file.
   */
  commandPath: string;

  /**
   * The command tokens that were resolved.
   */
  commandTokens: string[];

  /**
   * The part of the command string that has not yet been resolved.
   */
  remainingCommandString: string;

  /**
   * The arguments that have not yet been resolved. Takes precedence over
   * {@linkcode remainingCommandString} when set.
   */
  remainingArgv?: string[];

  /**
   * The path to the directory where the command's subcommands should live.
   */
  subcommandsDir: string;

  /**
   * The route params associated with the resolved command.
   */
  params?: RouteParams;
}

/**
 * Params for the {@linkcode resolveCommand} function.
 * @group Resolve
 */
export interface ResolveCommandParams {
  /**
   *  The command string to resolve a command file for.
   */
  commandString: string;

  /**
   * The arguments to resolve a command file for. Takes precedence over
   * {@linkcode commandString} when set.
   */
  argv?: string[];

  /**
   *  The path to the directory containing the command files.
   */
  commandsDir: string;

  /**
   * A function to parse the command string and options. Used to determine if
   * the command string contains any options and to remove them from the
   * remaining command string.
   */
  parseFn?: ParseCommandFn;

  /**
   * Options config that applies in addition to the resolved command's own
   * options, such as run-level, plugin, and parent command options. Used to
   * remove leading options before the command name and from the remaining
   * arguments so they and their values aren't treated as command names.
   */
  optionsConfig?: OptionsConfig;
}

/**
 * Resolves a command based on the provided command string and directory path,
 * returning the first matching command.
 *
 * This function attempts to locate a matching command file for the provided
 * command string. If found, it imports and returns the associated command. If a
 * command file isn't directly found, it checks if the path is a directory and
 * treats it as a pass-through command, allowing deeper command resolution.
 *
 * If neither a command file nor a directory is found, it checks for
 * parameterized command files (e.g., [param].ts or [...param].ts) in the
 * expected directory and tries to resolve them.
 *
 * The function provides detailed error feedback if the command can't be
 * resolved or if the found module doesn't export a default command.
 *
 * @returns An object containing details about the resolved command, the path to
 * the command file, any parameters, and a function to resolve the next command,
 * if any.
 *
 * @throws {UsageError | NotFoundError | MissingDefaultExportError} Throws an
 * error if command resolution fails due to missing tokens, command not found,
 * or missing default export.
 *
 * @group Resolve
 */
export async function resolveCommand({
  commandString,
  argv = splitTokens(commandString),
  commandsDir,
  parseFn = parseCommand,
  optionsConfig,
}: ResolveCommandParams): Promise<ResolvedCommand> {
  // Remove known leading options so the first argument is the command name,
  // e.g., `--env dev foo` -> `foo`. Unknown options are kept and rejected when
  // the command name is validated.
  if (argv[0]?.startsWith("-") && optionsConfig) {
    argv = await removeLeadingKnownOptions(argv, optionsConfig, parseFn);
    commandString = joinTokens(argv);
  }

  if (!argv.length) throw new CommandRequiredError();

  const [commandName, ...remainingArgv] = argv as [string, ...string[]];

  // Validate the command name and commands directory before resolving a command.
  validateResolvable(commandName, commandsDir);

  const subcommandsDir = join(commandsDir, commandName);
  const commandPath = formatFileName(subcommandsDir);
  const commandTokens = [commandName];
  const remainingCommandString = joinTokens(remainingArgv);
  let resolved: ResolvedCommand | undefined;

  // Attempt to load the command file.
  try {
    const { default: command }: { default: CommandModule } = await import(commandPath);

    if (!command) {
      throw new MissingDefaultExportError(commandName, commandPath);
    }

    resolved = {
      command,
      commandPath,
      commandName,
      commandTokens,
      remainingCommandString,
      remainingArgv,
      subcommandsDir,
    };
  } catch (err: unknown) {
    // If the file exists but couldn't be loaded for some other reason, forward
    // the error to avoid masking module errors.
    if (isFile(commandPath)) throw err;

    // If the command file doesn't exist, check if the path is a directory and
    // treat it as a pass-through command.
    if (isDirectory(subcommandsDir)) {
      resolved = {
        command: passThroughCommand,
        commandPath,
        commandName,
        commandTokens,
        remainingCommandString,
        remainingArgv,
        subcommandsDir,
      };
    }
  }

  // If the command file wasn't found, attempt to resolve a parameterized
  // command.
  if (!resolved) {
    resolved = await resolveParamCommand({
      commandString,
      argv,
      commandsDir,
      parseFn,
    });
  }

  // If the command file still wasn't found, throw an error.
  if (!resolved) {
    throw new NotFoundError(commandName, commandsDir);
  }

  return prepareResolvedCommand(resolved, parseFn, optionsConfig);
}

/**
 * Prepares a resolved command by ensuring the remaining arguments start with a
 * subcommand name and replacing the handler with a pass-through function if the
 * command won't be executed.
 *
 * @param resolved - The resolved command to prepare.
 * @param parseFn - The function used to parse the remaining arguments.
 * @param optionsConfig - Options config that applies in addition to the
 * command's own options, such as run-level, plugin, and parent command options.
 * @returns The prepared resolved command.
 *
 * @group Resolve
 */
export async function prepareResolvedCommand(
  resolved: ResolvedCommand,
  parseFn: ParseCommandFn = parseCommand,
  optionsConfig: OptionsConfig = {},
) {
  const isMiddleware = resolved.command.isMiddleware ?? true;

  // Ensure the remaining arguments start with a subcommand name by removing
  // any leading options. This will ensure they aren't treated as command names
  // which would cause errors during resolution. For example:
  // `--help foo` -> `foo`
  const remainingArgv = await removeLeadingOptions(
    resolved.remainingArgv ?? splitTokens(resolved.remainingCommandString),
    { ...optionsConfig, ...resolved.command.options },
    parseFn,
  );
  resolved.remainingArgv = remainingArgv;
  resolved.remainingCommandString = joinTokens(remainingArgv);

  // Replace the handler if the command won't be executed.
  if (!isMiddleware && remainingArgv.length) {
    resolved.command.handler = passThroughHandler;
  }
  return resolved;
}

/**
 * Resolve the default commands directory: the "commands" directory next to the
 * entry file the process was started with (`process.argv[1]`), followed through
 * symlinks so a CLI installed as a linked `bin` finds the directory beside its
 * real file.
 *
 * @returns The resolved path to the commands directory.
 * @throws {CliError} if the process has no entry file or no commands directory
 * is beside it.
 *
 * @group Resolve
 */
export function resolveDefaultCommandsDir(): string {
  const entryPath = process.argv[1];

  if (!entryPath) {
    throw new CliError(
      'Unable to find commands directory: the process has no entry file. Specify the path to a directory containing command modules using the "commandsDir" option.',
    );
  }

  const commandsDir = join(dirname(realpathSync(entryPath)), DEFAULT_COMMANDS_DIR_NAME);

  if (!isDirectory(commandsDir)) {
    throw new CliError(
      `Unable to find commands directory at ${commandsDir}. Specify the path to a directory containing command modules using the "commandsDir" option or create the directory next to the entry file.`,
    );
  }

  return commandsDir;
}

// Internal //

/**
 * Validates the command name and commands directory before resolving a command.
 *
 * @param commandName - The name of the command to validate.
 * @param commandsDir - The path to the directory containing command files.
 *
 * @throws {OptionsError | UsageError | NotFoundError} Throws an error if the
 * command name looks like an option, if the command name is a relative path, or
 * if the commands directory does not exist.
 */
function validateResolvable(commandName: string, commandsDir: string): void {
  validateCommandString(commandName);
  if (!isDirectory(commandsDir)) {
    throw new NotFoundError(commandName, commandsDir);
  }
}

/**
 * Attempts to load a command module by finding a param file name in the given
 * directory.
 */
async function resolveParamCommand({
  commandString,
  argv = splitTokens(commandString),
  commandsDir,
  parseFn = parseCommand,
}: ResolveCommandParams): Promise<ResolvedCommand | undefined> {
  if (!argv.length) throw new UsageError("Command required.");

  const fileNames = readdirSync(commandsDir);
  let tokens = argv as [string, ...string[]];
  let resolved: ResolvedCommand | undefined;

  // optimization opportunities:
  //   - cache the results of this function
  //   - parse all file names at once
  for (const fileName of fileNames) {
    const { spreadOperator, paramName } = parseFileName(fileName);

    // Skip files that don't match the expected param file name format.
    if (!paramName) continue;

    const commandName = removeFileExtension(fileName);
    const commandPath = join(commandsDir, formatFileName(commandName));
    const subcommandsDir = join(commandsDir, commandName);
    const [commandToken, ...remainingTokens] = tokens;

    // Empty the remaining arguments if the param has a spread operator (e.g.,
    // [...param].ts) indicating that all remaining tokens should be passed to
    // the command.
    const remainingArgv = spreadOperator ? [] : remainingTokens;
    const remainingCommandString = joinTokens(remainingArgv);

    // Attempt to load the command file.
    try {
      const { default: command } = await import(commandPath);

      if (!command) {
        throw new MissingDefaultExportError(tokens[0], commandPath);
      }

      // Parse the command string to separate the tokens from the options.
      if (command.options) {
        const parsed = await parseFn(argv, command.options);
        tokens = parsed.tokens as [string, ...string[]];
      }

      // If the param has a spread operator (e.g., [...param].ts), then pass all
      // command tokens as the param value. Otherwise, pass only the first
      // command token.
      const params = {
        [paramName]: spreadOperator ? tokens : commandToken,
      };

      resolved = {
        command,
        commandName,
        commandPath,
        commandTokens: spreadOperator ? tokens : [commandToken],
        params,
        remainingCommandString,
        remainingArgv,
        subcommandsDir,
      };
    } catch (err) {
      // If the file exists but couldn't be loaded for some other reason,
      // forward the error to avoid masking module errors.
      if (isFile(commandPath)) throw err;

      // If the command file doesn't exist, assume the path is a directory and
      // treat it as a pass-through command. This is safe to assume since the
      // paths are derived from readdir so we know they exist.
      resolved = {
        command: passThroughCommand,
        commandName,
        commandPath,
        commandTokens: [commandToken],
        params: {
          [paramName]: commandToken,
        },
        remainingCommandString,
        remainingArgv,
        subcommandsDir,
      };
    }

    // match found, stop searching
    return resolved;
  }
}
