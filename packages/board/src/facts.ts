/**
 * The entry `/facts`: the facts of the blocks of a design. A fact is the cost or the time of one call, the effect of a failure, a limit or a note.
 *
 * - The facts are a record from the id of a block to its facts. They are beside the board, because `readBoard` removes a field that it does not know.
 * - A host that keeps versions keeps the full record with each version. Thus an old version shows its own facts.
 * - The units are the texts of `@mark1russell7/quantity`. A caller calculates with that package.
 * - This module names no topic and has no I/O.
 */

import { err, ok, type Result } from "@mark1russell7/optional";
import { isRecord } from "@mark1russell7/optional/read";
import { isBlock } from "./blocks.ts";
import type { Board, BoardProblem } from "./document.ts";

/** An amount of a fact: a number and its unit, for example 0.02 USD or 1.5 s. */
export interface BlockAmount {
  readonly value: number;
  readonly unit: string;
}

/** The units of the cost of one call, when the host gives no `costUnits`. */
export const BLOCK_COST_UNITS: readonly string[] = ["USD"];

/** The units of the time of one call, the shortest first. */
export const BLOCK_TIME_UNITS: readonly string[] = ["ms", "s", "min", "h"];

/** The effect of a failure of a block on the parts that use it. */
export type BlockFailure = "stop" | "skip" | "backup";

/** The effects of a failure. `stop` is the default: the users stop too. With `skip` they go on, and with `backup` a different block takes over. */
export const BLOCK_FAILURES: readonly BlockFailure[] = ["stop", "skip", "backup"];

/** The facts of one block. Each field is optional, because a person fills a design step by step. */
export interface BlockFacts {
  /** The cost of one call. */
  readonly cost?: BlockAmount | undefined;
  /** The time of one call. */
  readonly time?: BlockAmount | undefined;
  readonly fails?: BlockFailure | undefined;
  /** The id of the block that takes over. Only `fails: "backup"` has it. */
  readonly backup?: string | undefined;
  /** The words of how the block fails, for example `rate limit`. */
  readonly how?: string | undefined;
  /** The words of the limits of the block, for example `200 requests per minute`. */
  readonly limits?: string | undefined;
  readonly note?: string | undefined;
  /** The key of the saved workflow that the block is. The host sets the form of a key with `FactsRules.workflowKey`. */
  readonly workflow?: string | undefined;
}

/** The facts of the blocks of a board, by the id of the block. A block with no facts is not in the record. */
export type BoardFacts = Readonly<Record<string, BlockFacts>>;

/** The facts of a board with no facts. */
export const NO_FACTS: BoardFacts = Object.freeze({});

/** The limits of the facts of a block. */
export const FACTS_LIMITS = {
  /** The largest value of an amount. */
  amount: 1_000_000_000,
  /** The most characters of each text. */
  text: 1000,
} as const;

/** The rules that a host sets. */
export interface FactsRules {
  /** The units of a cost. The default is `BLOCK_COST_UNITS`. */
  readonly costUnits?: readonly string[] | undefined;
  /** The form of the key of a workflow. The default is a text of 1 to 250 characters with no space. */
  readonly workflowKey?: RegExp | undefined;
}

const WORKFLOW_KEY = /^\S{1,250}$/;
const TEXT_FIELDS = ["how", "limits", "note"] as const;
const FIELDS: readonly string[] = ["cost", "time", "fails", "backup", "workflow", ...TEXT_FIELDS];

/** The name of a field, or an empty text for the whole record, and its problem. */
type Issue = readonly [field: string, problem: string];

function amountIssue(field: string, value: unknown, units: readonly string[]): Issue[] {
  if (value === undefined) return [];
  if (!isRecord(value) || Object.keys(value).some((key) => key !== "value" && key !== "unit")) return [[field, "is not a record of a value and a unit"]];
  const { value: n, unit } = value;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > FACTS_LIMITS.amount) return [[field, `has no value from 0 to ${FACTS_LIMITS.amount}`]];
  return typeof unit === "string" && units.includes(unit) ? [] : [[field, `has no unit of ${units.join(", ")}`]];
}

function blockIssues(id: string, value: unknown, rules: FactsRules): Issue[] {
  if (!isRecord(value)) return [["", "is not a record"]];
  const { fails, backup, workflow } = value;
  const out: Issue[] = Object.keys(value).filter((key) => !FIELDS.includes(key)).map((key) => [key, "is not a known field"]);
  out.push(...amountIssue("cost", value["cost"], rules.costUnits ?? BLOCK_COST_UNITS), ...amountIssue("time", value["time"], BLOCK_TIME_UNITS));
  if (fails !== undefined && !(BLOCK_FAILURES as readonly unknown[]).includes(fails)) out.push(["fails", `is not one of ${BLOCK_FAILURES.join(", ")}`]);
  if (fails === "backup" && backup === undefined) out.push(["backup", 'is missing: fails is "backup"']);
  else if (fails !== "backup" && backup !== undefined) out.push(["backup", 'is only for fails "backup"']);
  else if (backup !== undefined && (typeof backup !== "string" || backup === id)) out.push(["backup", "is not the id of a different block"]);
  // `search` ignores the state of a pattern with the flag `g`, and `test` does not.
  if (workflow !== undefined && (typeof workflow !== "string" || workflow.search(rules.workflowKey ?? WORKFLOW_KEY) === -1)) out.push(["workflow", "is not the key of a workflow"]);
  for (const field of TEXT_FIELDS) {
    const text = value[field];
    if (text !== undefined && (typeof text !== "string" || text.length > FACTS_LIMITS.text)) out.push([field, `is not a text of ${FACTS_LIMITS.text} characters or fewer`]);
  }
  return out;
}

/**
 * This function gives the problems of the form of a record of facts. It does not look at the board.
 * The path of a problem is `facts`, the id of the block and the name of the field.
 */
export function factsProblems(value: unknown, rules: FactsRules = {}): readonly BoardProblem[] {
  if (!isRecord(value)) return [{ path: ["facts"], problem: "is not a record with the facts of each block" }];
  return Object.entries(value).flatMap(([id, facts]) => blockIssues(id, facts, rules).map(([field, problem]) => ({ path: field === "" ? ["facts", id] : ["facts", id, field], problem })));
}

/** This function gives the facts of one block in a fixed order of fields. An empty text and the default failure have no field. */
function cleanFacts(facts: BlockFacts): BlockFacts {
  const { cost, time, fails, backup, workflow } = facts;
  const texts = TEXT_FIELDS.map((field) => [field, facts[field]?.trim() ?? ""] as const).filter(([, text]) => text !== "");
  return {
    ...(cost ? { cost: { value: cost.value, unit: cost.unit } } : {}),
    ...(time ? { time: { value: time.value, unit: time.unit } } : {}),
    ...(fails === undefined || fails === "stop" ? {} : { fails }),
    ...(backup === undefined ? {} : { backup }),
    ...Object.fromEntries(texts),
    ...(workflow === undefined ? {} : { workflow }),
  };
}

const blockIds = (board: Board): ReadonlySet<string> => new Set(board.shapes.filter(isBlock).map((shape) => shape.id));

/**
 * This function gives the facts of the blocks of a board, in the order of the board and in one fixed form.
 *
 * - The facts of a removed block go away.
 * - A block whose backup is gone has no backup. Thus its failure stops its users again.
 * - A block with no fact is not in the result.
 */
export function factsOn(board: Board, facts: BoardFacts): BoardFacts {
  const blocks = blockIds(board);
  const entries = [...blocks].flatMap((id): [string, BlockFacts][] => {
    const own = Object.hasOwn(facts, id) ? facts[id] : undefined;
    if (own === undefined) return [];
    const { fails: _fails, backup, ...rest } = own;
    const clean = cleanFacts(backup === undefined || blocks.has(backup) ? own : rest);
    return Object.keys(clean).length === 0 ? [] : [[id, clean]];
  });
  return Object.fromEntries(entries);
}

/** This function gives the clean facts of a board from an unknown value, or its problems. An id and a backup must be blocks of the board. */
export function readFacts(value: unknown, board: Board, rules: FactsRules = {}): Result<BoardFacts, readonly BoardProblem[]> {
  const problems = factsProblems(value, rules);
  if (problems.length > 0) return err(problems);
  const facts = value as BoardFacts;
  const blocks = blockIds(board);
  const unknown = Object.entries(facts).flatMap(([id, { backup }]): BoardProblem[] => {
    if (!blocks.has(id)) return [{ path: ["facts", id], problem: "is not the facts of a block of the board" }];
    return backup === undefined || blocks.has(backup) ? [] : [{ path: ["facts", id, "backup"], problem: `names ${backup}, which is not a block of the board` }];
  });
  return unknown.length > 0 ? err(unknown) : ok(factsOn(board, facts));
}

/** This function tells if two records of facts are equal. Each record is a result of `factsOn`, so the order of the fields is fixed. */
export function sameFacts(a: BoardFacts, b: BoardFacts): boolean {
  const ids = Object.keys(a);
  return ids.length === Object.keys(b).length && ids.every((id) => Object.hasOwn(b, id) && JSON.stringify(a[id]) === JSON.stringify(b[id]));
}
