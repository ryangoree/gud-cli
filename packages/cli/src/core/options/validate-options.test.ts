import { describe, expect, it } from "vitest";
import { OptionsError, validateOptions } from "#/core/options/validate-options";

describe("options", () => {
  describe("validator", () => {
    it("throws OptionsError on invalid option types", async () => {
      expect(() => {
        validateOptions({
          values: {
            foo: 123, // <-- number
          },
          config: {
            foo: {
              type: "string", // <-- should be a string
            },
          },
          validations: {
            type: true,
          },
        });
      }).toThrow(OptionsError);

      expect(() => {
        validateOptions({
          values: {
            foo: "bar", // <-- string
          },
          config: {
            foo: {
              type: "number", // <-- should be a number
            },
          },
          validations: {
            type: true,
          },
        });
      }).toThrow(OptionsError);

      expect(() => {
        validateOptions({
          values: {
            foo: "bar", // <-- string
          },
          config: {
            foo: {
              type: "boolean", // <-- should be a boolean
            },
          },
          validations: {
            type: true,
          },
        });
      }).toThrow(OptionsError);

      expect(() => {
        validateOptions({
          values: {
            foo: "bar", // <-- string
          },
          config: {
            foo: {
              type: "array", // <-- should be an array of strings
            },
          },
          validations: {
            type: true,
          },
        });
      }).toThrow(OptionsError);
    });

    it("throws OptionsError on values not in choices", async () => {
      const config = {
        str: { type: "string", choices: ["a", "b"] },
        num: { type: "number", choices: [1, 2] },
        arr: { type: "array", choices: ["x", "y"] },
      } as const;
      const validations = { type: true };

      expect(() => {
        validateOptions({ values: { str: "a", num: 2, arr: ["x", "y"] }, config, validations });
      }).not.toThrow();

      for (const values of [{ str: "c" }, { num: 3 }, { arr: ["x", "z"] }]) {
        expect(() => {
          validateOptions({ values, config, validations });
        }).toThrow(OptionsError);
      }
    });

    it("accepts empty arrays for array options", async () => {
      expect(() => {
        validateOptions({
          values: { foo: [] },
          config: { foo: { type: "array" } },
          validations: { type: true },
        });
      }).not.toThrow();

      expect(() => {
        validateOptions({
          values: { foo: [] },
          config: { foo: { type: "array", required: true } },
          validations: { type: true, required: true },
        });
      }).not.toThrow();
    });

    it("throws OptionsError on missing required options", async () => {
      expect(() => {
        validateOptions({
          values: {}, // <-- no values
          config: {
            foo: {
              type: "string",
              required: true, // <-- required value
            },
          },
          validations: {
            required: true,
          },
        });
      }).toThrow(OptionsError);
    });

    it("throws OptionsError on conflicts", async () => {
      expect(() => {
        validateOptions({
          values: {
            a: "foo",
            b: "bar", // <-- b is present
          },
          config: {
            a: {
              type: "string",
              conflicts: ["b"], // <-- conflicts with b
            },
            b: {
              type: "string",
            },
          },
          validations: {
            conflicts: true,
          },
        });
      }).toThrow(OptionsError);

      expect(() => {
        validateOptions({
          values: {
            a: "foo",
            B: "bar", // <-- B (b's alias) is present
          },
          config: {
            a: {
              type: "string",
              conflicts: ["b"], // <-- conflicts with b
            },
            b: {
              type: "string",
              alias: ["B"],
            },
          },
          validations: {
            conflicts: true,
          },
        });
      }).toThrow(OptionsError);

      expect(() => {
        validateOptions({
          values: {
            a: "foo",
            b: "bar", // <-- b is present
          },
          config: {
            a: {
              type: "string",
              conflicts: ["B"], // <-- conflicts with b's alias
            },
            b: {
              type: "string",
              alias: ["B"],
            },
          },
          validations: {
            conflicts: true,
          },
        });
      }).toThrow(OptionsError);
    });

    it("throws OptionsError on missing required option combos", async () => {
      expect(() => {
        validateOptions({
          values: {
            a: "foo", // <-- b is missing
          },
          config: {
            a: {
              type: "string",
              requires: ["b"], // <-- requires b
            },
            b: {
              type: "string",
            },
          },
          validations: {
            requires: true,
          },
        });
      }).toThrow(OptionsError);

      expect(() => {
        validateOptions({
          values: {
            a: "foo", // <-- b is missing
          },
          config: {
            a: {
              type: "string",
              requires: ["B"], // <-- requires b's alias
            },
            b: {
              type: "string",
              alias: ["B"],
            },
          },
          validations: {
            requires: true,
          },
        });
      }).toThrow(OptionsError);
    });
  });
});
