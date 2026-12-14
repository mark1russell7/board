import { describe, expect, it } from "vitest";
import {
  KIND_ID, applyChanges, blockKindOf, blockProblems, changeText, diffBoards, emptyBoard, isBlock, linkKindOf, linksBetween, problemText, readBoard, removeShapes,
  type ArrowShape, type BlockCatalog, type Board, type BoardShape,
} from "./index.ts";
import { SYSTEMS } from "./systems.ts";

const CATALOGS: readonly BlockCatalog[] = [SYSTEMS];
const OTHER: BlockCatalog = { id: "garden", name: "Garden", blocks: [{ id: "garden/bed", name: "Bed", about: "It has plants.", color: "green", outline: "rect", icon: "M4 4h16" }], links: [{ id: "garden/path", name: "Path", about: "A person walks on it.", dashed: false }] };

const block = (id: string, kind: string, x = 0, y = 0): BoardShape => ({ id, layer: "main", kind: "box", rect: { x, y, w: 176, h: 72 }, outline: "rounded", text: `The ${kind}`, block: `systems/${kind}` });
const link = (id: string, from: string, to: string, kind = "call"): ArrowShape => ({ id, layer: "main", kind: "arrow", from: { shape: from }, to: { shape: to }, head: "arrow", link: `systems/${kind}` });
const boardOf = (...shapes: BoardShape[]): Board => ({ ...emptyBoard("Support agent"), shapes });

/** A design of 5 blocks and 4 arrows: the acceptance case of the first systems design tool. */
const DESIGN = boardOf(
  block("person", "person"), block("agent", "agent", 260), block("model", "model", 520, -100), block("tool", "tool", 520, 100), block("store", "data-store", 780, 100),
  link("a1", "person", "agent"), link("a2", "agent", "model"), link("a3", "agent", "tool"), link("a4", "tool", "store", "data"),
);

const read = (value: unknown, catalogs: readonly BlockCatalog[] | undefined = CATALOGS): Board | string[] => {
  const r = readBoard(value, { catalogs });
  return r.tag === "ok" ? r.value : r.error.map(problemText);
};

describe("a design of blocks and links", () => {
  it("opens the same after a save of 5 blocks and 4 arrows", () => {
    expect(read(JSON.parse(JSON.stringify(DESIGN)))).toEqual(DESIGN);
  });

  it("comes back from the changes of its first version", () => {
    const start = emptyBoard("Board");
    const r = applyChanges(start, JSON.parse(JSON.stringify(diffBoards(start, DESIGN))));
    expect(r.tag === "ok" && r.value).toEqual(DESIGN);
  });

  it("gives a change for a new kind of a block", () => {
    const next = { ...DESIGN, shapes: DESIGN.shapes.map((s) => (s.id === "tool" && s.kind === "box" ? { ...s, block: "systems/skill" } : s)) };
    expect(diffBoards(DESIGN, next).map((c) => changeText(c, DESIGN))).toEqual(["changed a block (skill)"]);
  });

  it("names the kind in the words of a change", () => {
    const words = diffBoards(DESIGN, removeShapes(DESIGN, ["store"])).map((c) => changeText(c, DESIGN));
    expect(words).toEqual(["removed a block (data store)", "removed an arrow (data)"]);
    expect(changeText({ op: "add", shape: DESIGN.shapes[0]!, index: 0 }, emptyBoard("Board"))).toBe("added a block (person)");
    expect(changeText({ op: "remove", id: "gone" }, DESIGN)).toBe("removed a shape");
  });
});

describe("the checks of the blocks and the links", () => {
  it("refuses an unknown kind", () => {
    expect(read(boardOf(block("a", "robot")))).toEqual(["shapes[0].block names the unknown block kind systems/robot"]);
    expect(read(boardOf(block("a", "agent"), block("b", "tool"), link("x", "a", "b", "wire")))).toEqual(["shapes[2].link names the unknown link kind systems/wire"]);
  });

  it("refuses a kind id of a bad form, also with no catalog", () => {
    const bad = { ...boardOf(), shapes: [{ ...block("a", "agent"), block: "agent" }, { ...block("b", "agent"), block: 3 }, { ...link("x", "a", "b"), link: "systems/" }] };
    expect(read(bad, undefined)).toEqual(["shapes[0].block is not a kind id: <catalog>/<kind>", "shapes[1].block is not a kind id: <catalog>/<kind>", "shapes[2].link is not a kind id: <catalog>/<kind>"]);
  });

  it("refuses a link with an end that is not a block", () => {
    const note: BoardShape = { id: "n", layer: "main", kind: "note", rect: { x: 0, y: 0, w: 100, h: 100 }, color: "yellow", text: "Why?" };
    expect(read(boardOf(block("a", "agent"), note, link("x", "a", "n")))).toEqual(["shapes[2].to is not a block: the link Call joins two blocks"]);
    expect(read(boardOf({ ...link("x", "a", "n"), from: { at: { x: 0, y: 0 } }, to: { at: { x: 9, y: 9 } } }))).toEqual([
      "shapes[0].from is not a block: the link Call joins two blocks",
      "shapes[0].to is not a block: the link Call joins two blocks",
    ]);
  });

  it("refuses a call that its kind does not permit, and accepts data in its place", () => {
    const blocks = [block("a", "agent"), block("s", "data-store")];
    expect(read(boardOf(...blocks, link("x", "a", "s")))).toEqual(["shapes[2].link cannot go from Agent to Data store: the link Call does not join them"]);
    expect(read(boardOf(...blocks, link("x", "s", "a")))).toEqual(["shapes[2].link cannot go from Data store to Agent: the link Call does not join them"]);
    expect(read(boardOf(...blocks, link("x", "a", "s", "data")))).toHaveProperty("shapes.length", 3);
  });

  it("gives one problem, not two, for a link to an unknown block kind", () => {
    expect(read(boardOf(block("a", "agent"), block("b", "robot"), link("x", "a", "b")))).toEqual(["shapes[1].block names the unknown block kind systems/robot"]);
  });

  it("keeps notes, plain boxes and plain arrows next to the blocks", () => {
    const { link: _link, ...plain } = link("x", "a", "b");
    const { block: _block, ...box } = block("b", "agent") as BoardShape & { block: string };
    expect(read(boardOf(block("a", "agent"), box as BoardShape, plain))).toHaveProperty("shapes.length", 3);
  });

  it("does not join two blocks of different catalogs", () => {
    const bed: BoardShape = { ...(block("g", "agent") as BoardShape & { kind: "box" }), block: "garden/bed" };
    expect(read(boardOf(block("a", "agent"), bed, link("x", "a", "g", "data")), [SYSTEMS, OTHER])).toEqual(["shapes[2].link cannot go from Agent to Bed: the link Data does not join them"]);
  });

  it("gives at most 20 problems from the reader, and each one from the check", () => {
    const board = boardOf(...Array.from({ length: 30 }, (_, i) => block(`b${i}`, "robot")));
    expect(read(board)).toHaveLength(20);
    expect(blockProblems(board, CATALOGS)).toHaveLength(30);
  });
});

describe("the catalog of an AI system", () => {
  it("has the nine parts and the two links, each with a kind id of the catalog", () => {
    expect(SYSTEMS.blocks.map((b) => b.name)).toEqual(["Agent", "Model", "Tool", "Skill", "Workflow", "Data store", "Queue", "Person", "Outside service"]);
    expect(SYSTEMS.links.map((l) => l.name)).toEqual(["Call", "Data"]);
    const ids = [...SYSTEMS.blocks, ...SYSTEMS.links].map((k) => k.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(KIND_ID.test(id) && id.startsWith(`${SYSTEMS.id}/`), id).toBe(true);
  });

  it("names only its own block kinds in the rules of its links", () => {
    const known = new Set(SYSTEMS.blocks.map((b) => b.id));
    for (const l of SYSTEMS.links) for (const id of [...(l.from ?? []), ...(l.to ?? [])]) expect(known.has(id), id).toBe(true);
  });

  it("has a link for each pair of parts, and the reader agrees with linksBetween for each pair and link", () => {
    for (const a of SYSTEMS.blocks) {
      for (const b of SYSTEMS.blocks) {
        const fits = linksBetween(CATALOGS, a.id, b.id);
        expect(fits.length, `${a.id} to ${b.id}`).toBeGreaterThan(0);
        for (const l of SYSTEMS.links) {
          const at = (id: string, kind: string): BoardShape => ({ ...(block(id, "agent") as BoardShape & { kind: "box" }), block: kind });
          const board = boardOf(at("a", a.id), at("b", b.id), { ...link("x", "a", "b"), link: l.id });
          expect(blockProblems(board, CATALOGS).length === 0, `${l.id}: ${a.id} to ${b.id}`).toBe(fits.includes(l));
        }
      }
    }
  });

  it("gives a call first where a call fits, and only data at a store or a queue", () => {
    const names = (a: string, b: string): string[] => linksBetween(CATALOGS, `systems/${a}`, `systems/${b}`).map((l) => l.name);
    expect(names("agent", "model")).toEqual(["Call", "Data"]);
    expect(names("model", "agent")).toEqual(["Data"]);
    expect(names("queue", "workflow")).toEqual(["Data"]);
    expect(names("agent", "robot")).toEqual([]);
    expect(linksBetween(CATALOGS, undefined, "systems/agent")).toEqual([]);
  });

  it("finds a kind by its id", () => {
    expect(blockKindOf(CATALOGS, "systems/agent")?.name).toBe("Agent");
    expect(blockKindOf(CATALOGS, "systems/call")).toBeUndefined();
    expect(linkKindOf(CATALOGS, "systems/call")?.name).toBe("Call");
    expect(linkKindOf(CATALOGS, undefined)).toBeUndefined();
    expect(DESIGN.shapes.filter(isBlock)).toHaveLength(5);
  });
});
