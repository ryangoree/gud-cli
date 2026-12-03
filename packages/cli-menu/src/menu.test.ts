// Must be imported first so `node:fs` is mocked before other modules load it
import "@gud/cli/testing";

import { Client, command, help, type ResolvedCommand, run } from "@gud/cli";
import { mockCommandModule } from "@gud/cli/testing";
import { beforeEach, describe, expect, type Mock, test, vi } from "vitest";
import { type CommandPromptOptions, commandPrompt } from "./command-prompt";
import { menu } from "./menu";

vi.mock("./command-prompt", async (importOriginal) => {
  const original: any = await importOriginal();
  return {
    ...original,
    commandPrompt: vi.fn<(options: CommandPromptOptions) => ResolvedCommand[]>(
      ({ commandsDir }): ResolvedCommand[] => [
        {
          command: {
            handler: vi.fn(({ next, data }) => next(data)),
          },
          commandName: "mock-command",
          remainingCommandString: "",
          commandPath: `${commandsDir}/mock-command`,
          commandTokens: ["mock-command"],
          subcommandsDir: `${commandsDir}/mock-command`,
          params: {},
        },
      ],
    ),
  };
});

beforeEach(() => {
  (commandPrompt as Mock).mockClear();
  vi.restoreAllMocks();
});

/**
 * Make the next command prompt act as if the user selected `help`.
 */
function selectHelpOnce() {
  (commandPrompt as Mock).mockImplementationOnce(({ onHelp }: CommandPromptOptions) => {
    onHelp?.();
    return [];
  });
}

test("It shows the command menu when no command string is provided", async () => {
  await run({
    command: "",
    // Pass a commandsDir to prevent @gud/cli from trying to auto-detect it,
    // which would cause an error because there is none.
    commandsDir: "commands",
    plugins: [menu()],
  });

  expect(commandPrompt).toHaveBeenCalled();
});

test("It shows the command menu when the last resolved command requires a subcommand", async () => {
  mockCommandModule("commands/foo", command({ requiresSubcommand: true }));

  await run({
    command: "foo",
    commandsDir: "commands",
    plugins: [menu()],
  });

  expect(commandPrompt).toHaveBeenCalled();
});

test("It doesn't show the command menu when the last resolved command doesn't require a subcommand", async () => {
  mockCommandModule("commands/foo");

  await run({
    command: "foo",
    commandsDir: "commands",
    plugins: [],
  });

  expect(commandPrompt).not.toHaveBeenCalled();
});

describe("help choice", () => {
  test("It offers help when the help plugin is present", async () => {
    await run({
      command: "",
      commandsDir: "commands",
      plugins: [help(), menu()],
    });

    expect(commandPrompt).toHaveBeenCalledWith(
      expect.objectContaining({ onHelp: expect.any(Function) }),
    );
  });

  test("It doesn't offer help when the help plugin is missing", async () => {
    await run({
      command: "",
      commandsDir: "commands",
      plugins: [menu()],
    });

    expect(commandPrompt).toHaveBeenCalledWith(expect.objectContaining({ onHelp: undefined }));
  });

  test("It doesn't offer help when showHelp is false", async () => {
    await run({
      command: "",
      commandsDir: "commands",
      plugins: [help(), menu({ showHelp: false })],
    });

    expect(commandPrompt).toHaveBeenCalledWith(expect.objectContaining({ onHelp: undefined }));
  });

  test("It prints help from the root menu when help is selected", async () => {
    const logSpy = vi.spyOn(Client.prototype, "log").mockImplementation(() => {});
    selectHelpOnce();

    await run({
      command: "",
      commandsDir: "commands",
      plugins: [help(), menu()],
    });

    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("Usage:"));
  });

  test("It prints help for the parent command from a submenu", async () => {
    const fooHandler = vi.fn(({ next, data }) => next(data));
    mockCommandModule(
      "commands/foo",
      command({
        description: "The foo command",
        requiresSubcommand: true,
        handler: fooHandler,
      }),
    );
    const logSpy = vi.spyOn(Client.prototype, "log").mockImplementation(() => {});
    selectHelpOnce();

    await run({
      command: "foo",
      commandsDir: "commands",
      plugins: [help(), menu()],
    });

    expect(fooHandler).not.toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("The foo command"));
  });

  test("It doesn't show a submenu when the help flag is passed", async () => {
    mockCommandModule(
      "commands/foo",
      command({ description: "The foo command", requiresSubcommand: true }),
    );
    const logSpy = vi.spyOn(Client.prototype, "log").mockImplementation(() => {});

    await run({
      command: "foo --help",
      commandsDir: "commands",
      plugins: [help(), menu()],
    });

    expect(commandPrompt).not.toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("The foo command"));
  });

  test("It doesn't show another menu when help is selected in a submenu of the root menu", async () => {
    mockCommandModule(
      "commands/foo",
      command({ description: "The foo command", requiresSubcommand: true }),
    );
    const logSpy = vi.spyOn(Client.prototype, "log").mockImplementation(() => {});

    // Act as if the user selected `foo` in the root menu, then `help` in its
    // submenu, which returns `foo` even though it requires a subcommand.
    (commandPrompt as Mock).mockImplementationOnce(
      async ({ onHelp, resolveFn, commandsDir }: CommandPromptOptions) => {
        const foo = await resolveFn!({ commandString: "foo", commandsDir });
        onHelp?.();
        return [foo];
      },
    );

    await run({
      command: "",
      commandsDir: "commands",
      plugins: [help(), menu()],
    });

    expect(commandPrompt).toHaveBeenCalledOnce();
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("The foo command"));
  });

  test("It uses custom help flags", async () => {
    let helpValue: unknown;
    selectHelpOnce();
    vi.spyOn(Client.prototype, "log").mockImplementation(() => {});

    await run({
      command: "",
      commandsDir: "commands",
      plugins: [
        help({ helpFlags: ["assist"] }),
        menu(),
        {
          name: "spy",
          init: ({ hooks }) => {
            hooks.on("beforeExecute", async ({ state }) => {
              helpValue = await state.options.assist?.();
            });
          },
        },
      ],
    });

    expect(helpValue).toBe(true);
  });
});
