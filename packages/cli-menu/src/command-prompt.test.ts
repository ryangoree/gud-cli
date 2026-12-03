// Must be imported first so `node:fs` is mocked before other modules load it
import "@gud/cli/testing";

import type { Client } from "@gud/cli";
import { mockCommandModule, unmockAllCommandModules } from "@gud/cli/testing";
import type { Choice } from "prompts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { commandPrompt } from "./command-prompt";

/**
 * Create a client that records the choices it was prompted with and selects
 * the choice with the given title.
 */
function mockClient(selectTitle?: string) {
  const prompts: Choice[][] = [];
  const client = {
    prompt: vi.fn(async ({ choices }: { choices: Choice[] }) => {
      prompts.push(choices);
      if (!selectTitle) return;
      return choices.find(({ title }) => title.includes(selectTitle))?.value;
    }),
  } as unknown as Client;
  return { client, prompts };
}

function titles(choices: Choice[]) {
  return choices.map(({ title }) => title);
}

describe("commandPrompt", () => {
  beforeEach(() => {
    unmockAllCommandModules();
  });

  describe("help choice", () => {
    it("is shown last when onHelp is provided", async () => {
      mockCommandModule("commands/foo");
      const { client, prompts } = mockClient();

      await commandPrompt({
        commandsDir: "commands",
        client,
        showDescriptions: false,
        onCancel: () => {},
        onHelp: () => {},
      });

      expect(titles(prompts[0]!).at(-1)).toContain("help");
    });

    it("isn't shown when onHelp isn't provided", async () => {
      mockCommandModule("commands/foo");
      const { client, prompts } = mockClient();

      await commandPrompt({
        commandsDir: "commands",
        client,
        showDescriptions: false,
        onCancel: () => {},
      });

      expect(titles(prompts[0]!)).toEqual(["foo"]);
    });

    it("isn't shown when there's a help command", async () => {
      mockCommandModule("commands/foo");
      mockCommandModule("commands/help");
      const { client, prompts } = mockClient();

      await commandPrompt({
        commandsDir: "commands",
        client,
        showDescriptions: false,
        onCancel: () => {},
        onHelp: () => {},
      });

      expect(titles(prompts[0]!).sort()).toEqual(["foo", "help"]);
    });

    it("calls onHelp and returns the selection history when selected", async () => {
      mockCommandModule("commands/foo");
      const { client } = mockClient("? help");
      const onHelp = vi.fn();
      const onCancel = vi.fn();

      const selected = await commandPrompt({
        commandsDir: "commands",
        client,
        showDescriptions: false,
        onCancel,
        onHelp,
      });

      expect(onHelp).toHaveBeenCalledOnce();
      expect(onCancel).not.toHaveBeenCalled();
      expect(selected).toEqual([]);
    });
  });
});
