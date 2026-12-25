import { random } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import { emptyBoard, type Board, type BoardShape } from "./document.ts";
import { BLOCK_FAILURES, BLOCK_TIME_UNITS, FACTS_LIMITS, factsOn, factsProblems, NO_FACTS, readFacts, sameFacts, type BlockFacts, type BoardFacts, type FactsRules } from "./facts.ts";
import { problemText } from "./read.ts";

// Each test is a probe of one class of fault: a bad amount that a sum then uses, the facts of a block that is gone, or a backup that is gone.

const block = (id: string, kind: string): BoardShape => ({ id, layer: "main", kind: "box", rect: { x: 0, y: 0, w: 148, h: 64 }, outline: "rounded", block: `systems/${kind}` });
const BOARD: Board = {
  ...emptyBoard("Plan"),
  shapes: [block("agent", "agent"), block("model", "model"), block("spare", "model"), { id: "plain", layer: "main", kind: "box", rect: { x: 0, y: 0, w: 100, h: 60 }, outline: "rect" }],
};
const FACTS: BoardFacts = {
  agent: { cost: { value: 0.01, unit: "USD" }, time: { value: 200, unit: "ms" } },
  model: { time: { value: 2, unit: "s" }, fails: "backup", backup: "spare", how: "rate limit", limits: "200 requests per minute", note: "the large one" },
};
const without = (id: string): Board => ({ ...BOARD, shapes: BOARD.shapes.filter((shape) => shape.id !== id) });
const problemsOf = (value: unknown, rules?: FactsRules): string[] => {
  const read = readFacts(value, BOARD, rules);
  return read.tag === "ok" ? [] : read.error.map(problemText);
};

describe("readFacts", () => {
  it("reads good facts, and gives them in the order of the board with no empty field", () => {
    expect(readFacts(FACTS, BOARD)).toMatchObject({ tag: "ok", value: FACTS });
    const loose = { model: { note: "  ", fails: "stop" }, agent: { how: " slow ", cost: { unit: "USD", value: 0 } } };
    expect(readFacts(loose, BOARD)).toMatchObject({ tag: "ok", value: { agent: { cost: { value: 0, unit: "USD" }, how: "slow" } } });
    expect(readFacts({}, BOARD)).toMatchObject({ tag: "ok", value: NO_FACTS });
  });

  it("names the block and the field of each problem", () => {
    const bad: [unknown, string][] = [
      [[], "facts is not a record with the facts of each block"],
      [{ model: "cheap" }, "facts.model is not a record"],
      [{ model: { price: 1 } }, "facts.model.price is not a known field"],
      [{ model: { cost: 1 } }, "facts.model.cost is not a record of a value and a unit"],
      [{ model: { cost: { value: 1, unit: "USD", per: "call" } } }, "facts.model.cost is not a record of a value and a unit"],
      [{ model: { cost: { value: -1, unit: "USD" } } }, "facts.model.cost has no value from 0 to 1000000000"],
      [{ model: { cost: { value: Number.NaN, unit: "USD" } } }, "facts.model.cost has no value from 0 to 1000000000"],
      [{ model: { cost: { value: FACTS_LIMITS.amount * 2, unit: "USD" } } }, "facts.model.cost has no value from 0 to 1000000000"],
      [{ model: { cost: { value: 1, unit: "s" } } }, "facts.model.cost has no unit of USD"],
      [{ model: { time: { value: 1, unit: "USD" } } }, "facts.model.time has no unit of ms, s, min, h"],
      [{ model: { fails: "explodes" } }, "facts.model.fails is not one of stop, skip, backup"],
      [{ model: { fails: "backup" } }, 'facts.model.backup is missing: fails is "backup"'],
      [{ model: { backup: "spare" } }, 'facts.model.backup is only for fails "backup"'],
      [{ model: { fails: "backup", backup: "model" } }, "facts.model.backup is not the id of a different block"],
      [{ model: { note: "x".repeat(FACTS_LIMITS.text + 1) } }, "facts.model.note is not a text of 1000 characters or fewer"],
      [{ model: { workflow: "two words" } }, "facts.model.workflow is not the key of a workflow"],
      [{ plain: { note: "a plain box" } }, "facts.plain is not the facts of a block of the board"],
      [{ model: { fails: "backup", backup: "gone" } }, "facts.model.backup names gone, which is not a block of the board"],
    ];
    for (const [value, problem] of bad) expect(problemsOf(value), problem).toEqual([problem]);
    expect(problemsOf({ model: { cost: 1, fails: "explodes" }, agent: 3 })).toHaveLength(3);
  });

  it("follows the rules of the host for the units and the key of a workflow", () => {
    const rules = { costUnits: ["CHF"], workflowKey: /^flow\.[a-z]+$/g };
    expect(problemsOf({ model: { cost: { value: 1, unit: "USD" } } }, rules)).toEqual(["facts.model.cost has no unit of CHF"]);
    const good = { model: { cost: { value: 1, unit: "CHF" }, workflow: "flow.water" }, agent: { workflow: "flow.garden" } };
    // A pattern with the flag `g` keeps a state. The second read has the same result as the first one.
    for (const _ of [1, 2]) expect(problemsOf(good, rules)).toEqual([]);
    expect(problemsOf({ model: { workflow: "water" } }, rules)).toEqual(["facts.model.workflow is not the key of a workflow"]);
  });
});

describe("factsOn", () => {
  it("removes the facts of a removed block, and the backup that is gone", () => {
    expect(Object.keys(factsOn(without("agent"), FACTS))).toEqual(["model"]);
    expect(factsOn(without("spare"), FACTS)["model"]).toEqual({ time: { value: 2, unit: "s" }, how: "rate limit", limits: "200 requests per minute", note: "the large one" });
  });

  it("reads only the own facts of a block with the name of an object method", () => {
    const board = { ...BOARD, shapes: [block("constructor", "agent"), block("__proto__", "agent")] };
    expect(Object.keys(factsOn(board, {}))).toEqual([]);
    expect(Object.keys(factsOn(board, JSON.parse('{"__proto__":{"note":"a"}}') as BoardFacts))).toEqual(["__proto__"]);
  });

  it("gives a fixed point that the reader accepts, for each seed", () => {
    for (let seed = 0; seed < 200; seed += 1) {
      const { next: r } = random(seed);
      const ids = Array.from({ length: 5 }, (_, i) => `b${i}`);
      const pick = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)]!;
      const facts = Object.fromEntries(ids.filter(() => r() < 0.7).map((id): [string, BlockFacts] => {
        const fails = r() < 0.5 ? pick(BLOCK_FAILURES) : undefined;
        return [id, { ...(r() < 0.5 ? { time: { value: r() * 100, unit: pick(BLOCK_TIME_UNITS) } } : {}), ...(fails ? { fails } : {}), ...(fails === "backup" ? { backup: pick(ids.filter((other) => other !== id)) } : {}), note: pick(["", " a ", "b"]) }];
      }));
      const board = { ...BOARD, shapes: ids.filter(() => r() < 0.7).map((id) => block(id, "agent")) };
      const clean = factsOn(board, facts);
      expect(factsProblems(facts), `seed ${seed}`).toEqual([]);
      const read = readFacts(clean, board);
      expect(read.tag === "ok" && sameFacts(read.value, clean), `seed ${seed}`).toBe(true);
    }
  });
});

describe("sameFacts", () => {
  it("compares the ids and each field", () => {
    expect(sameFacts(factsOn(BOARD, FACTS), FACTS)).toBe(true);
    expect(sameFacts(factsOn(without("agent"), FACTS), FACTS)).toBe(false);
    expect(sameFacts(FACTS, { ...FACTS, agent: { cost: { value: 0.02, unit: "USD" } } })).toBe(false);
    expect(sameFacts({ a: {} }, { b: {} })).toBe(false);
  });
});
