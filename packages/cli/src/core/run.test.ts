// Must be imported first so `node:fs` is mocked before other modules load it
import "#/utils/testing/command-modules";

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "#/core/client";
import { Context } from "#/core/context";
import { CliError } from "#/core/errors";
import type { HookPayload } from "#/core/hooks";
import type { Plugin } from "#/core/plugin";
import { run } from "#/core/run";
import { State } from "#/core/state";
import {
  mockCommandModule,
  mockCommandModules,
  unmockAllCommandModules,
} from "#/utils/testing/command-modules";
import { createStubPlugin } from "#/utils/testing/plugin";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("run", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    unmockAllCommandModules();
  });

  it('defaults to the "commands" directory next to the entry file', async () => {
    const originalArgv = process.argv;
    process.argv = [...originalArgv];
    process.argv[1] = fileURLToPath(import.meta.url);
    const { mock } = mockCommandModule(join(__dirname, "commands/foo"));

    try {
      await run({
        command: "foo",
      });
    } finally {
      process.argv = originalArgv;
    }

    expect(mock.handler).toHaveBeenCalled();
  });

  it("imports commands from a custom commands directory", async () => {
    const commandsDir = "custom-commands";

    // Mock the command module in the custom commands dir
    const { mock } = mockCommandModule(`${commandsDir}/foo`);

    // Run with the custom commands dir
    await run({
      command: "foo",
      commandsDir,
    });

    // Expect the handler from the custom commands dir to have been called
    expect(mock.handler).toHaveBeenCalled();
  });

  it("initializes plugins with the correct context", async () => {
    mockCommandModule("commands/foo");
    const plugin = createStubPlugin({
      init: vi.fn(),
    });
    const { init, ...pluginInfo } = plugin;

    // Run
    await run({
      command: "foo",
      commandsDir: "commands",
      plugins: [plugin],
    });

    // Expect the plugin to have been initialized with the correct context
    expect(init).toHaveBeenCalledWith(expect.any(Context));
    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({
        commandString: "foo",
        commandsDir: "commands",
        plugins: {
          [plugin.name]: expect.objectContaining(pluginInfo),
        },
      } satisfies Partial<Context>),
    );
  });

  it("passes data through the command chain", async () => {
    // Mock a few command modules
    mockCommandModules({
      "commands/foo": {
        handler: ({ next, data }) => next(data),
      },
      "commands/foo/bar": {
        handler: ({ next, data }) => next(data),
      },
      "commands/foo/bar/baz": {
        handler: ({ end, data }) => end(data),
      },
    });

    const initialData = "hello, world!";

    // Run
    const result = await run({
      command: "foo bar baz",
      commandsDir: "commands",
      initialData,
    });

    // Expect the result to be the initial data
    expect(result).toBe(initialData);
  });

  it("returns the data from the last command in the chain", async () => {
    const dataFromBar = "data from bar";

    // Mock a few command modules
    mockCommandModules({
      "commands/foo": {
        handler: ({ next }) => next("foo"),
      },
      "commands/foo/bar": {
        handler: ({ end }) => end(dataFromBar),
      },
    });

    // Run
    const result = await run({
      command: "foo bar",
      commandsDir: "commands",
      initialData: "hello, world!",
    });

    // Expect the result to be the data from the last command
    expect(result).toBe(dataFromBar);
  });

  it('ends the command chain when "end()" is called', async () => {
    const dataFromBar = "data from bar";
    mockCommandModules({
      "commands/foo": {
        handler: ({ next }) => next("foo"),
      },
      "commands/foo/bar": {
        handler: ({ end }) => end(dataFromBar),
      },
      "commands/foo/bar/baz": {
        handler: ({ end }) => end("baz"),
      },
    });

    // Run
    const result = await run({
      command: "foo bar baz",
      commandsDir: "commands",
      initialData: "hello, world!",
    });

    // Expect the result to be the data from the last command
    expect(result).toBe(dataFromBar);
  });

  it("handles commands that call an action without awaiting", async () => {
    const endData = "end data";
    mockCommandModules({
      "commands/foo": {
        // Not awaited
        handler: ({ next }) => {
          next("not awaited");
        },
      },
      "commands/foo/bar": {
        // Doesn't resolve right away
        handler: ({ end }) => {
          return new Promise((resolve) => {
            setTimeout(() => {
              end(endData);
              resolve(undefined);
            }, 100);
          });
        },
      },
    });

    // Run
    const result = await run({
      command: "foo bar",
      commandsDir: "commands",
    });

    // Should still get the data from the last command
    expect(result).toBe(endData);
  });

  it("handles commands that don't call an action", async () => {
    const endData = "end data";
    mockCommandModules({
      "commands/foo": {
        // No action
        handler: () => {},
      },
      "commands/foo/bar": {
        // Doesn't resolve right away
        handler: ({ end }) => {
          return new Promise((resolve) => {
            setTimeout(() => {
              end(endData);
              resolve(undefined);
            }, 100);
          });
        },
      },
    });

    // Run
    const result = await run({
      command: "foo bar",
      commandsDir: "commands",
    });

    // Should still get the data from the last command
    expect(result).toBe(endData);
  });

  it("passes on data set with setData()", async () => {
    mockCommandModules({
      "commands/foo": {
        // No action
        handler: ({ setData }) => setData("from foo"),
      },
      "commands/foo/bar": {
        handler: async ({ data, setData, next }) => {
          await setData(`${data} and bar`);
          return next();
        },
      },
      "commands/foo/bar/baz": {
        handler: ({ data, end }) => end(`${data} and baz`),
      },
    });

    const result = await run({
      command: "foo bar baz",
      commandsDir: "commands",
    });

    expect(result).toBe("from foo and bar and baz");
  });

  it("keeps the data when undefined is passed and clears it with null", async () => {
    let dataInBar: unknown;
    mockCommandModules({
      "commands/foo": {
        handler: ({ next }) => next(undefined),
      },
      "commands/foo/bar": {
        handler: ({ data, end }) => {
          dataInBar = data;
          return end(null);
        },
      },
    });

    const result = await run({
      command: "foo bar",
      commandsDir: "commands",
      initialData: "initial",
    });

    expect(dataInBar).toBe("initial");
    expect(result).toBe(null);
  });

  it("forks a new set of commands", async () => {
    mockCommandModule("commands/foo", {
      handler: async ({ fork, end }) => {
        const forked = await fork<string>({
          initialData: "forked",
          commands: [
            {
              handler: ({ data, next }) => next(`${data} and first`),
            },
            {
              handler: ({ data, end }) => end(`${data} and second`),
            },
          ],
        });
        return end(forked.toUpperCase());
      },
    });

    const result = await run({ command: "foo", commandsDir: "commands" });

    expect(result).toBe("FORKED AND FIRST AND SECOND");
  });

  it("keeps option values with spaces from a command array", async () => {
    mockCommandModule("commands/hello", {
      options: { name: { type: "string" } },
      handler: ({ options, end }) => end(options.values.name),
    });

    for (const name of ["Bob Smith", "a  b", 'say "hi"']) {
      const result = await run({
        command: ["hello", "--name", name],
        commandsDir: "commands",
      });
      expect(result).toBe(name);
    }
  });

  it("resolves a subcommand that matches a leading option or its value", async () => {
    const { mocks } = mockCommandModules({
      "commands/deploy": {
        options: { "dry-run": { type: "boolean" }, target: { type: "string" } },
        handler: vi.fn(({ next }) => next()),
      },
      "commands/deploy/run": {
        handler: vi.fn(({ end }) => end("ran")),
      },
    });

    const result = await run({
      command: ["deploy", "--dry-run", "--target", "run", "run"],
      commandsDir: "commands",
    });

    expect(result).toBe("ran");
    expect(mocks["commands/deploy/run"].handler).toHaveBeenCalledOnce();
  });

  it("accepts run-level options before the first command", async () => {
    const { mocks } = mockCommandModules({
      "commands/app": {
        handler: vi.fn(({ next }) => next()),
      },
      "commands/app/start": {
        handler: vi.fn(({ options, end }) => end(options.values.env)),
      },
    });

    for (const command of [
      ["-e", "dev", "app", "start"],
      ["--env=dev", "app", "start"],
    ]) {
      const result = await run({
        command,
        commandsDir: "commands",
        options: { env: { type: "string", alias: ["e"] } },
      });
      expect(result).toBe("dev");
    }
    expect(mocks["commands/app/start"].handler).toHaveBeenCalledTimes(2);
  });

  it("doesn't resolve the values of run-level or parent command options as subcommands", async () => {
    const { mocks } = mockCommandModules({
      "commands/app": {
        options: { region: { type: "string" } },
        handler: vi.fn(({ next }) => next()),
      },
      "commands/app/deploy": {
        handler: vi.fn(({ next }) => next()),
      },
      "commands/app/deploy/start": {
        handler: vi.fn(({ options, end }) => end(`${options.values.env} ${options.values.region}`)),
      },
    });

    const result = await run({
      command: ["app", "--env", "dev", "deploy", "--region", "us", "start"],
      commandsDir: "commands",
      options: { env: { type: "string" } },
    });

    expect(result).toBe("dev us");
    expect(mocks["commands/app/deploy/start"].handler).toHaveBeenCalledOnce();
  });

  it("doesn't resolve a non-middleware command's option values as subcommands", async () => {
    const { mocks } = mockCommandModules({
      "commands/hello": {
        isMiddleware: false,
        options: { name: { type: "string" } },
        handler: vi.fn(({ options, end }) => end(options.values.name)),
      },
      "commands/hello/sub": {
        handler: vi.fn(({ end }) => end("sub")),
      },
    });

    const result = await run({
      command: ["hello", "--name", "Bob", "--help"],
      commandsDir: "commands",
    });

    expect(result).toBe("Bob");
    expect(mocks["commands/hello/sub"].handler).not.toHaveBeenCalled();
  });

  it("skips a non-middleware command when a subcommand follows its options", async () => {
    const { mocks } = mockCommandModules({
      "commands/hello": {
        isMiddleware: false,
        options: { name: { type: "string" } },
        handler: vi.fn(({ end }) => end("hello")),
      },
      "commands/hello/sub": {
        handler: vi.fn(({ end }) => end("sub")),
      },
    });
    const helloHandler = mocks["commands/hello"].handler;

    const result = await run({
      command: ["hello", "--name", "Bob", "sub"],
      commandsDir: "commands",
    });

    expect(result).toBe("sub");
    expect(helloHandler).not.toHaveBeenCalled();
  });

  it("parses a command the same with and without a default command", async () => {
    mockCommandModule("commands/hello", {
      options: { name: { type: "string" } },
      handler: ({ options, end }) => end(options.values.name),
    });

    const withoutDefault = await run({
      command: ["hello", "--name", 'say "hi"'],
      commandsDir: "commands",
    });
    const withDefault = await run({
      command: ["--name", 'say "hi"'],
      defaultCommand: "hello",
      commandsDir: "commands",
    });

    expect(withoutDefault).toBe('say "hi"');
    expect(withDefault).toBe(withoutDefault);
  });

  describe("lifecycle", () => {
    it("calls beforeParse hook with the correct payload", async () => {
      mockCommandModule("commands/foo");

      // Setup mock hook
      const beforeParse = vi.fn(() => {});

      // Run
      await run({
        command: "foo",
        commandsDir: "commands",
        hooks: { beforeParse },
      });

      // Expect the hook to have been called with the correct payload
      expect(beforeParse).toHaveBeenCalledWith({
        commandString: "foo",
        argv: ["foo"],
        optionsConfig: expect.any(Object),
        setParsedOptionsAndSkip: expect.any(Function),
        skip: expect.any(Function),
        setParseFn: expect.any(Function),
        context: expect.any(Context),
      } satisfies HookPayload<"beforeParse">);
    });

    it("calls afterParse hook with the correct payload", async () => {
      mockCommandModule("commands/foo");

      // Setup mock hook
      const afterParse = vi.fn(() => {});

      // Run
      await run({
        command: "foo",
        commandsDir: "commands",
        hooks: { afterParse },
      });

      // Expect the hook to have been called with the correct payload
      expect(afterParse).toHaveBeenCalledWith({
        context: expect.any(Context),
        parsedOptions: expect.any(Object),
        setParsedOptions: expect.any(Function),
      } satisfies HookPayload<"afterParse">);
    });

    it("calls beforeResolve hook with the correct payload", async () => {
      mockCommandModule("commands/foo");

      // Setup mock hook
      const beforeResolve = vi.fn(() => {});

      // Run
      await run({
        command: "foo",
        commandsDir: "commands",
        hooks: { beforeResolve },
      });

      // Expect the hook to have been called with the correct payload
      expect(beforeResolve).toHaveBeenCalledWith({
        commandString: "foo",
        argv: ["foo"],
        commandsDir: "commands",
        setResolveFn: expect.any(Function),
        setParseFn: expect.any(Function),
        addResolvedCommands: expect.any(Function),
        skip: expect.any(Function),
        context: expect.any(Context),
      } satisfies HookPayload<"beforeResolve">);
    });

    it("calls afterResolve hook with the correct payload", async () => {
      mockCommandModule("commands/foo");

      // Setup mock hook
      const afterResolve = vi.fn(() => {});

      // Run
      await run({
        command: "foo",
        commandsDir: "commands",
        hooks: { afterResolve },
      });

      // Expect the hook to have been called with the correct payload
      expect(afterResolve).toHaveBeenCalledWith({
        addResolvedCommands: expect.any(Function),
        context: expect.any(Context),
        resolvedCommands: expect.any(Array),
      } satisfies HookPayload<"afterResolve">);
    });

    it("calls beforeExecute hook with the correct payload", async () => {
      mockCommandModule("commands/foo");

      // Setup mock hook
      const beforeExecute = vi.fn(() => {});

      // Run
      await run({
        command: "foo",
        commandsDir: "commands",
        hooks: { beforeExecute },
      });

      // Expect the hook to have been called with the correct payload
      expect(beforeExecute).toHaveBeenCalledWith({
        initialData: undefined,
        setInitialData: expect.any(Function),
        setResultAndSkip: expect.any(Function),
        skip: expect.any(Function),
        state: expect.any(State),
      } satisfies HookPayload<"beforeExecute">);
    });

    it("calls afterExecute hook with the correct payload", async () => {
      mockCommandModule("commands/foo");

      // Setup mock hook
      const afterExecute = vi.fn(() => {});

      // Run
      await run({
        command: "foo",
        commandsDir: "commands",
        hooks: { afterExecute },
      });

      // Expect the hook to have been called with the correct payload
      expect(afterExecute).toHaveBeenCalledWith({
        result: undefined,
        setResult: expect.any(Function),
        state: expect.any(State),
      } satisfies HookPayload<"afterExecute">);
    });

    it("calls beforeStateChange hook with the correct payload", async () => {
      mockCommandModule("commands/foo");

      // Setup mock hook
      const mockHook = vi.fn(() => {});

      // Run
      await run({
        command: "foo",
        commandsDir: "commands",
        plugins: [
          {
            name: "test",
            version: "0.0.0",
            init: ({ hooks }) => {
              // Register the hook
              hooks.on("beforeStateChange", mockHook);
            },
          },
        ],
      });

      // Expect the hook to have been called with the correct payload
      expect(mockHook).toHaveBeenCalledWith({
        changes: expect.any(Object),
        setChanges: expect.any(Function),
        skip: expect.any(Function),
        state: expect.any(State),
      } satisfies HookPayload<"beforeStateChange">);
    });

    it("calls afterStateChange hook with the correct payload", async () => {
      mockCommandModule("commands/foo");

      // Setup mock hook
      const mockHook = vi.fn(() => {});

      // Run
      await run({
        command: "foo",
        commandsDir: "commands",
        plugins: [
          {
            name: "test",
            version: "0.0.0",
            init: ({ hooks }) => {
              hooks.on("afterStateChange", mockHook);
            },
          },
        ],
      });

      // Expect the hook to have been called with the correct payload
      expect(mockHook).toHaveBeenCalledWith({
        changes: expect.any(Object),
        state: expect.any(State),
      } satisfies HookPayload<"afterStateChange">);
    });

    it("calls beforeCommand hook with the correct payload", async () => {
      mockCommandModules({
        "commands/foo": {
          handler: ({ next }) => next(),
        },
        "commands/foo/bar": {
          handler: ({ end }) => end(),
        },
      });

      // Setup mock hook
      const beforeCommand = vi.fn(() => {});

      // Run
      await run({
        command: "foo bar",
        commandsDir: "commands",
        hooks: { beforeCommand },
      });

      // Expect the hook to have been called with the correct payload
      expect(beforeCommand).toHaveBeenCalledWith({
        data: undefined,
        command: expect.any(Object),
        params: expect.any(Object),
        setParams: expect.any(Function),
        setData: expect.any(Function),
        setCommand: expect.any(Function),
        state: expect.any(State),
      } satisfies HookPayload<"beforeCommand">);
    });

    it("calls afterCommand hook with the correct payload", async () => {
      mockCommandModules({
        "commands/foo": {
          handler: ({ next }) => next(),
        },
        "commands/foo/bar": {
          handler: ({ end }) => end(),
        },
      });

      // Setup mock hook
      const afterCommand = vi.fn(() => {});

      // Run
      await run({
        command: "foo bar",
        commandsDir: "commands",
        hooks: { afterCommand },
      });

      // Expect the hook to have been called with the correct payload
      expect(afterCommand).toHaveBeenCalledWith({
        data: undefined,
        command: expect.any(Object),
        setData: expect.any(Function),
        state: expect.any(State),
      } satisfies HookPayload<"afterCommand">);
    });

    it("calls beforeEnd hook with the correct payload", async () => {
      mockCommandModule("commands/foo", {
        handler: ({ end }) => end(),
      });

      // Setup mock hook
      const beforeEnd = vi.fn(() => {});

      // Run
      await run({
        command: "foo",
        commandsDir: "commands",
        hooks: { beforeEnd },
      });

      // Expect the hook to have been called with the correct payload
      expect(beforeEnd).toHaveBeenCalledWith({
        data: undefined,
        setData: expect.any(Function),
        state: expect.any(State),
      } satisfies HookPayload<"beforeEnd">);
    });

    describe("beforeCommand hook", () => {
      it("can set the data passed to the command", async () => {
        mockCommandModule("commands/foo", {
          handler: ({ data, end }) => end(`${data} and foo`),
        });

        const result = await run({
          command: "foo",
          commandsDir: "commands",
          initialData: "initial",
          hooks: {
            beforeCommand: ({ setData }) => setData("from hook"),
          },
        });

        expect(result).toBe("from hook and foo");
      });
    });

    describe("afterCommand hook", () => {
      it("receives the data output by the command", async () => {
        mockCommandModules({
          "commands/foo": {
            handler: ({ setData }) => setData("from foo"),
          },
          "commands/foo/bar": {
            handler: ({ end }) => end("from bar"),
          },
        });

        const outputs: Record<string, unknown> = {};
        await run({
          command: "foo bar",
          commandsDir: "commands",
          initialData: "initial",
          hooks: {
            afterCommand: ({ command, data }) => {
              outputs[command.commandName] = data;
            },
          },
        });

        expect(outputs).toEqual({ foo: "from foo", bar: "from bar" });
      });

      it("can set the data output by the command", async () => {
        mockCommandModules({
          "commands/foo": {
            // No action
            handler: () => {},
          },
          "commands/foo/bar": {
            handler: ({ data, end }) => end(`${data} and bar`),
          },
        });

        const result = await run({
          command: "foo bar",
          commandsDir: "commands",
          initialData: "initial",
          hooks: {
            afterCommand: ({ command, data, setData }) => {
              setData(`${data} after ${command.commandName}`);
            },
          },
        });

        expect(result).toBe("initial after foo and bar after bar");
      });
    });

    describe("error hook", () => {
      it("is called with the correct payload", async () => {
        mockCommandModule("commands/foo", {
          handler: () => {
            throw new CliError("test");
          },
        });

        // Setup mock hook
        const beforeError = vi.fn(() => {});

        // Run
        await run({
          command: "foo",
          commandsDir: "commands",
          hooks: { beforeError },
        }).catch(() => {});

        // Expect the hook to have been called with the correct payload
        expect(beforeError).toHaveBeenCalledWith({
          context: expect.any(Context),
          error: expect.any(CliError),
          ignore: expect.any(Function),
          setError: expect.any(Function),
        } satisfies HookPayload<"beforeError">);
      });

      it("can set the error", async () => {
        const originalError = new Error("original error");
        const pluginError = new Error("plugin error");

        mockCommandModule("commands/foo", {
          handler: () => {
            throw originalError;
          },
        });

        // Create a plugin that sets the error
        const plugin: Plugin = {
          name: "test",
          version: "0.0.0",
          init: ({ hooks }) => {
            hooks.on("beforeError", ({ setError }) => {
              setError(pluginError);
            });
          },
        };

        const withoutPlugin = (await run({
          command: "foo",
          commandsDir: "commands",
        }).catch((e) => e)) as CliError;

        const withPlugin = (await run({
          command: "foo",
          commandsDir: "commands",
          plugins: [plugin],
        }).catch((e) => e)) as CliError;

        expect(withoutPlugin.message).toBe(originalError.message);
        expect(withPlugin.message).toBe(pluginError.message);
      });

      it("can ignore the error", async () => {
        const originalError = new Error("original error");

        mockCommandModule("commands/foo", {
          handler: () => {
            throw originalError;
          },
        });

        // Create a plugin that sets the result
        const plugin: Plugin = {
          name: "test",
          version: "0.0.0",
          init: ({ hooks }) => {
            hooks.on("beforeError", ({ ignore }) => {
              ignore();
            });
          },
        };

        expect(
          await run({
            command: "foo",
            commandsDir: "commands",
            plugins: [plugin],
          }),
        ).toBe(undefined);
      });
    });

    describe("beforeExit hook", () => {
      const data = "test data";
      it("can cancel the exit", async () => {
        mockCommandModules({
          "commands/foo": {
            handler: ({ context }) => {
              context.exit();
            },
          },
          "commands/foo/bar": {
            handler: ({ end }) => {
              console.log("end", end);
              end(data);
            },
          },
        });

        // Run and expect
        const result = await run({
          command: "foo bar",
          commandsDir: "commands",
          hooks: {
            beforeExit: ({ cancel }) => {
              console.log("cancel", cancel);
              cancel();
            },
          },
        });

        // Expect the result to be the data from the last command
        expect(result).toBe(data);
      });

      it("is called with the correct payload", async () => {
        const code = 1;
        const message = "test";
        mockCommandModule("commands/foo", {
          handler: ({ context }) => {
            context.exit(code, message);
          },
        });

        // Setup mock hook
        const beforeExit = vi.fn(({ cancel }) => {
          cancel();
        });

        // Run
        await run({
          command: "foo",
          commandsDir: "commands",
          hooks: { beforeExit },
        }).catch(() => {});

        // Expect the hook to have been called with the correct payload
        expect(beforeExit).toHaveBeenCalledWith({
          context: expect.any(Context),
          code,
          setCode: expect.any(Function),
          message,
          setMessage: expect.any(Function),
          cancel: expect.any(Function),
        } satisfies HookPayload<"beforeExit">);
      });

      it("can set the exit code", async () => {
        const originalCode = 1;
        const hookCode = 2;

        const exitSpy = vi.spyOn(process, "exit").mockImplementation((() => {}) as any);

        mockCommandModule("commands/foo", {
          handler: ({ context }) => {
            context.exit(originalCode);
          },
        });

        // Expect the command to throw the original error without the plugin
        await run({
          command: "foo",
          commandsDir: "commands",
          hooks: {
            beforeExit: ({ setCode }) => {
              setCode(hookCode);
            },
          },
        });

        expect(exitSpy).toHaveBeenCalledWith(hookCode);
      });

      it("can set the message", async () => {
        const originalMessage = "original message";
        const hookMessage = "hook message";

        mockCommandModule("commands/foo", {
          handler: ({ context }) => {
            context.exit(1, originalMessage);
          },
        });

        // Spy on the client's error method
        const clientLogSpy = vi.spyOn(Client.prototype, "error");

        // Prevent the process from exiting
        vi.spyOn(process, "exit").mockImplementation((() => {}) as any);

        // Expect the command to throw the original error without the plugin
        await run({
          command: "foo",
          commandsDir: "commands",
          hooks: {
            beforeExit: ({ setMessage }) => {
              setMessage(hookMessage);
            },
          },
        });

        // Expect the message from the hook to have been used
        expect(clientLogSpy).toHaveBeenCalledWith(hookMessage);
      });
    });
  });
});
