// Must be imported first so `node:fs` is mocked before other modules load it
import "#/utils/testing/command-modules";

import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandModule } from "#/core/command";
import { CliError } from "#/core/errors";
import type { OptionsConfig } from "#/core/options/options";
import { type ResolvedCommand, resolveCommand, resolveDefaultCommandsDir } from "#/core/resolve";
import { mockCommandModules, unmockAllCommandModules } from "#/utils/testing/command-modules";

describe("resolve", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    unmockAllCommandModules();
  });

  it("resolves commands using the file system", async () => {
    const commandModules = {
      "commands/foo.js": {
        handler: () => {},
      },
      "commands/foo/bar.js": {
        handler: () => {},
      },
      "commands/foo/bar/baz.js": {
        handler: () => {},
      },
    };
    mockCommandModules(commandModules);

    const commandString = "foo bar baz";
    const commandsDir = "commands";
    let resolved = await resolveCommand({
      commandString,
      commandsDir,
    });

    expect(resolved).toMatchObject({
      command: commandModules["commands/foo.js"],
      commandPath: "commands/foo.js",
      commandName: "foo",
      commandTokens: ["foo"],
      remainingCommandString: "bar baz",
      remainingArgv: ["bar", "baz"],
      subcommandsDir: "commands/foo",
    } as ResolvedCommand);

    resolved = await resolveCommand({
      commandString: resolved.remainingCommandString,
      commandsDir: resolved.subcommandsDir,
    });

    expect(resolved).toMatchObject({
      command: commandModules["commands/foo/bar.js"],
      commandPath: "commands/foo/bar.js",
      commandName: "bar",
      commandTokens: ["bar"],
      remainingCommandString: "baz",
      remainingArgv: ["baz"],
      subcommandsDir: "commands/foo/bar",
    } as ResolvedCommand);

    resolved = await resolveCommand({
      commandString: resolved.remainingCommandString,
      commandsDir: resolved.subcommandsDir,
    });

    expect(resolved).toMatchObject({
      command: commandModules["commands/foo/bar/baz.js"],
      commandPath: "commands/foo/bar/baz.js",
      commandName: "baz",
      commandTokens: ["baz"],
      remainingCommandString: "",
      remainingArgv: [],
      subcommandsDir: "commands/foo/bar/baz",
    } as ResolvedCommand);
  });

  it("resolves param commands", async () => {
    const commandModules = {
      "commands/[qux].js": {
        handler: () => {},
      },
      "commands/[qux]/[...quux].js": {
        handler: () => {},
      },
    };
    mockCommandModules(commandModules);

    const commandString = "do re mi";
    const commandsDir = "commands";
    let resolved = await resolveCommand({
      commandString,
      commandsDir,
    });

    expect(resolved).toEqual({
      command: commandModules["commands/[qux].js"],
      commandName: "[qux]",
      commandPath: "commands/[qux].js",
      commandTokens: ["do"],
      remainingCommandString: "re mi",
      remainingArgv: ["re", "mi"],
      params: {
        qux: "do",
      },
      subcommandsDir: "commands/[qux]",
    } as ResolvedCommand);

    resolved = await resolveCommand({
      commandString: resolved.remainingCommandString,
      commandsDir: resolved.subcommandsDir,
    });

    expect(resolved).toEqual({
      command: commandModules["commands/[qux]/[...quux].js"],
      commandName: "[...quux]",
      commandPath: "commands/[qux]/[...quux].js",
      commandTokens: ["re", "mi"],
      remainingCommandString: "",
      remainingArgv: [],
      params: {
        quux: ["re", "mi"],
      },
      subcommandsDir: "commands/[qux]/[...quux]",
    } as ResolvedCommand);
  });

  it("resolves arguments containing spaces", async () => {
    const commandModules = {
      "commands/foo.js": {
        options: { name: { type: "string" } },
        handler: () => {},
      },
    } satisfies Record<string, CommandModule>;
    mockCommandModules(commandModules);

    const resolved = await resolveCommand({
      commandString: 'foo --name "Bob Smith" bar',
      argv: ["foo", "--name", "Bob Smith", "bar"],
      commandsDir: "commands",
    });

    expect(resolved).toMatchObject({
      commandName: "foo",
      remainingCommandString: "bar",
      remainingArgv: ["bar"],
    } as ResolvedCommand);
  });

  it("removes known options before the command name", async () => {
    mockCommandModules({
      "commands/foo.js": { handler: () => {} },
    });
    const optionsConfig = {
      env: { type: "string", alias: ["e"] },
      verbose: { type: "boolean" },
    } satisfies OptionsConfig;

    for (const argv of [
      ["--env", "dev", "foo", "bar"],
      ["-e", "dev", "--verbose", "foo", "bar"],
      ["--env=dev", "foo", "bar"],
    ]) {
      const resolved = await resolveCommand({
        commandString: argv.join(" "),
        argv,
        commandsDir: "commands",
        optionsConfig,
      });

      expect(resolved).toMatchObject({
        commandName: "foo",
        commandTokens: ["foo"],
        remainingArgv: ["bar"],
      } as ResolvedCommand);
    }
  });

  it("rejects unknown options before the command name", async () => {
    mockCommandModules({
      "commands/foo.js": { handler: () => {} },
    });

    await expect(
      resolveCommand({
        commandString: "--env dev --nope foo",
        argv: ["--env", "dev", "--nope", "foo"],
        commandsDir: "commands",
        optionsConfig: { env: { type: "string" } },
      }),
    ).rejects.toThrow('Unknown option "--nope"');
  });

  it("removes leading options from the given options config", async () => {
    mockCommandModules({
      "commands/foo.js": {
        options: { name: { type: "string" } },
        handler: () => {},
      },
    });

    const resolved = await resolveCommand({
      commandString: "foo --env dev --name Bob bar",
      argv: ["foo", "--env", "dev", "--name", "Bob", "bar"],
      commandsDir: "commands",
      optionsConfig: { env: { type: "string" } },
    });

    expect(resolved).toMatchObject({
      commandName: "foo",
      remainingCommandString: "bar",
      remainingArgv: ["bar"],
    } as ResolvedCommand);
  });
});

describe("resolveDefaultCommandsDir", () => {
  const originalArgv = process.argv;
  let tempDir: string;

  beforeEach(() => {
    process.argv = [...originalArgv];
    tempDir = realpathSync(mkdtempSync(join(tmpdir(), "gud-cli-")));
    mkdirSync(join(tempDir, "src", "commands"), { recursive: true });
    writeFileSync(join(tempDir, "src", "cli.js"), "");
  });

  afterEach(() => {
    process.argv = originalArgv;
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("resolves the commands directory next to the entry file", () => {
    process.argv[1] = join(tempDir, "src", "cli.js");

    expect(resolveDefaultCommandsDir()).toBe(join(tempDir, "src", "commands"));
  });

  it("resolves the commands directory next to the real file of a symlinked entry", () => {
    mkdirSync(join(tempDir, "bin"));
    symlinkSync(join(tempDir, "src", "cli.js"), join(tempDir, "bin", "cli"));
    process.argv[1] = join(tempDir, "bin", "cli");

    expect(resolveDefaultCommandsDir()).toBe(join(tempDir, "src", "commands"));
  });

  it("throws when no commands directory is next to the entry file", () => {
    writeFileSync(join(tempDir, "cli.js"), "");
    process.argv[1] = join(tempDir, "cli.js");

    expect(() => resolveDefaultCommandsDir()).toThrow(CliError);
  });
});
