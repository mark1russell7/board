import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkCatalog, checkRecord, checkRecordTests, type Mount, type ComponentRecord } from "@mark1russell7/splay/catalog";
import { SHAPES, type Shape } from "@mark1russell7/splay/shapes";
import { describe, expect, it } from "vitest";
import { fakeHost, listenerCount } from "../test/fake-page.ts";
import * as entry from "./catalog.ts";
import { BOARD_RECORDS, BOARD_SHAPE, BOARD_TOOLS, mountBoard, type BoardProps } from "./catalog.ts";
import { readRows } from "./catalog-mount.ts";
import { BOARD_CHANGE_OPS } from "./changes.ts";

// The contract test of the component records of this package. It goes over each record of `BOARD_RECORDS`.
// The checks are the functions of the entry `/catalog` of `@mark1russell7/splay`, with the shape `board` in the registry of shapes.

type Fixture = { readonly props?: unknown; readonly rows?: unknown };
type Record = (typeof BOARD_RECORDS)[number];

const REGISTRY: readonly Shape[] = [...SHAPES, BOARD_SHAPE];

/** The mount function fits the mount contract of splay. The typecheck of the tests fails when it does not. */
const CONTRACT: Mount<BoardProps, unknown, HTMLElement> = mountBoard;

/** This function gives the record after the check of splay. A record with a problem fails the test with its problems. */
function checked(record: Record): ComponentRecord {
  const result = checkRecord(record, REGISTRY);
  if (result.tag === "err") throw new Error(result.error.map((p) => `${p.pointer}: ${p.words}`).join("\n"));
  return result.value;
}

/** The files of the source of this package that are not tests. */
const SOURCE = join(dirname(fileURLToPath(import.meta.url)));
const files = readdirSync(SOURCE).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));

/** The names of the functions `mount...` that each source file exports. Each is a visual part that needs a record. */
const mountsOf = (file: string): string[] => [...readFileSync(join(SOURCE, file), "utf8").matchAll(/^export (?:async )?function (mount[A-Z]\w*)/gm)].map((m) => m[1]!);
const PARTS = files.flatMap(mountsOf);

describe("the records of the components of the package", () => {
  it("has at least one record, and one record for each mount function of the source", () => {
    expect(BOARD_RECORDS.length).toBeGreaterThan(0);
    expect(PARTS).toContain(CONTRACT.name);
    for (const part of PARTS) {
      const named = BOARD_RECORDS.filter((record) => record.module.export === part);
      expect(named, `The mount function ${part} has no record in BOARD_RECORDS.`).toHaveLength(1);
    }
  });

  it("is a correct catalog of splay, and each record names a function that the entry exports", () => {
    expect(checkCatalog(BOARD_RECORDS, REGISTRY)).toMatchObject({ tag: "ok" });
    for (const record of BOARD_RECORDS) expect(typeof (entry as unknown as { [name: string]: unknown })[record.module.export], `${record.id} names ${record.module.export}`).toBe("function");
  });

  it("names the same tools and the same ops as the code", () => {
    const [record] = BOARD_RECORDS;
    expect(record!.props.properties.tools.items.enum).toEqual(BOARD_TOOLS);
    expect(record!.actions[0].payload.properties.change.properties.op.enum).toEqual(BOARD_CHANGE_OPS);
  });

  for (const record of BOARD_RECORDS) {
    describe(record.id, () => {
      it("passes checkRecord of splay, and holds only JSON data", () => {
        expect(checked(record).id).toBe(record.id);
        expect(JSON.parse(JSON.stringify(record))).toEqual(record);
      });

      it("passes checkRecordTests of splay: each fit fixture and the preview fit, and each misfit fixture has a problem at its field", () => {
        expect(record.tests.misfit.length).toBeGreaterThan(0);
        expect(checkRecordTests(checked(record), REGISTRY)).toEqual([]);
        const preview = { ...checked(record), tests: { fit: [record.preview], misfit: [] } };
        expect(checkRecordTests(preview, REGISTRY)).toEqual([]);
      });

      it("has the same rule for the rows as the reader of the board", () => {
        for (const fixture of [record.preview, ...record.tests.fit] as readonly Fixture[]) expect(readRows(fixture.rows, "Board").problems).toBeUndefined();
        for (const misfit of record.tests.misfit as readonly (Fixture & { field: string })[]) {
          const problems = readRows(misfit.rows, "Board").problems?.map((p) => `/rows/${p.path.join("/")}`) ?? [];
          expect(problems).toEqual(misfit.field.startsWith("/rows/") ? [misfit.field] : []);
        }
      });

      it("mounts its preview with no warning and no event, and destroy removes each node and each listener", () => {
        const host = fakeHost();
        const warnings: string[] = [];
        const events: string[] = [];
        const mount = (entry as unknown as { [name: string]: (el: unknown, input: unknown) => { update(r: unknown, p?: unknown): void; destroy(): void } })[record.module.export]!(host, {
          props: record.preview.props,
          rows: record.preview.rows,
          theme: "light",
          emit: (event: string) => events.push(event),
          logger: { warn: (message: string) => warnings.push(message) },
        });
        expect(host.children.length).toBeGreaterThan(0);
        expect(listenerCount(host)).toBeGreaterThan(0);
        for (const fixture of record.tests.fit as readonly Fixture[]) mount.update(fixture.rows, fixture.props);
        mount.update(record.preview.rows, record.preview.props);
        expect(warnings).toEqual([]);
        expect(events).toEqual([]);
        mount.destroy();
        expect(host.children).toHaveLength(0);
        expect(listenerCount(host)).toBe(0);
      });
    });
  }
});
