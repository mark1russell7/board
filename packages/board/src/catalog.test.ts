import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { schemaChecker, type JsonSchema } from "@mark1russell7/optional/schema";
import { describe, expect, it } from "vitest";
import { fakeHost, listenerCount } from "../test/fake-page.ts";
import * as entry from "./catalog.ts";
import { BOARD_RECORDS, BOARD_SHAPE } from "./catalog.ts";
import { readRows } from "./catalog-mount.ts";

// The contract test of the component records of this package. It goes over each record of `BOARD_RECORDS`.
// A check with the functions of `@mark1russell7/splay/catalog` (`checkRecord`, `checkRecordTests`) needs that package as a dependency.
// The checks here follow the same rules, with `schemaChecker` for the props and `readBoard` for the rows.

type Fixture = { readonly props?: unknown; readonly rows?: unknown };
type Record = (typeof BOARD_RECORDS)[number];

const RECORD_KEYS = ["id", "version", "kind", "places", "title", "hint", "icon", "layer", "order", "accepts", "props", "actions", "module", "fits", "preview", "tests"];
const KINDS = ["chart", "table", "diagram", "cards", "sequence", "figures", "text", "frame"];
const ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const PATH_DATA = /^\s*[Mm][\s\d.,eE+\-MmLlHhVvCcSsQqTtAaZz]*$/;

/** This function gives the JSON Pointers of the problems of a fixture, like `validate` of splay: the props, then the rows. */
function problemsOf(record: Record, fixture: Fixture): string[] {
  const checker = schemaChecker(record.props as unknown as JsonSchema);
  if (checker.tag !== "ok") throw new Error("The schema of the props is not a JSON Schema.");
  const out: string[] = [];
  const props = checker.value(fixture.props ?? {});
  if (props.tag === "err") out.push(...props.error.map((e) => `/props${e.pointer}`));
  const rows = readRows(fixture.rows, "Board");
  if (rows.problems !== undefined) out.push(...rows.problems.map((p) => `/rows/${p.path.join("/")}`));
  return out;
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
    expect(PARTS).toContain("mountBoard");
    for (const part of PARTS) {
      const named = BOARD_RECORDS.filter((record) => record.module.export === part);
      expect(named, `The mount function ${part} has no record in BOARD_RECORDS.`).toHaveLength(1);
    }
  });

  it("has a unique id for each record, and a mount function that the entry exports", () => {
    expect(new Set(BOARD_RECORDS.map((r) => r.id)).size).toBe(BOARD_RECORDS.length);
    for (const record of BOARD_RECORDS) expect(typeof (entry as unknown as { [name: string]: unknown })[record.module.export], `${record.id} names ${record.module.export}`).toBe("function");
  });

  for (const record of BOARD_RECORDS) {
    describe(record.id, () => {
      it("is a correct record of version 1: its fields, its names, its module address and its icon", () => {
        expect(Object.keys(record).sort()).toEqual([...RECORD_KEYS].sort());
        expect(record.id).toMatch(ID);
        expect(record.version).toMatch(SEMVER);
        expect(KINDS).toContain(record.kind);
        expect(record.places.length).toBeGreaterThan(0);
        expect(new Set(record.places).size).toBe(record.places.length);
        for (const text of [record.title, record.hint]) expect(text.trim()).not.toBe("");
        for (const d of record.icon) expect(d).toMatch(PATH_DATA);
        expect(Number.isFinite(record.order)).toBe(true);
        expect(record.module.href.startsWith("/shared/")).toBe(true);
        expect(record.module.href.slice("/shared/".length).split("/").every((s) => /^[A-Za-z0-9._@~+-]+$/.test(s) && s !== "." && s !== "..")).toBe(true);
        expect(record.module.export).toMatch(/^[A-Za-z_$][\w$]*$/);
        // The record holds only JSON data.
        expect(JSON.parse(JSON.stringify(record))).toEqual(record);
        for (const fit of record.fits) {
          expect(fit.weight).toBeGreaterThan(0);
          expect(fit.words.length).toBeGreaterThan(0);
          for (const word of fit.words) expect(word).toBe(word.toLowerCase());
        }
      });

      it("accepts only shapes that its registry has, and its props and payloads are JSON Schemas of draft 2020-12", () => {
        const registry = [BOARD_SHAPE.id as string];
        for (const accept of record.accepts) expect(registry).toContain(accept.shape);
        expect(schemaChecker(record.props as unknown as JsonSchema).tag).toBe("ok");
        expect((record.props as { $schema: string }).$schema).toBe("https://json-schema.org/draft/2020-12/schema");
        const events = new Set<string>();
        for (const action of record.actions) {
          expect(events.has(action.event)).toBe(false);
          events.add(action.event);
          expect(action.event).toMatch(/^[a-z][a-z0-9-]*$/);
          expect(schemaChecker(action.payload as unknown as JsonSchema).tag).toBe("ok");
          expect(action.says.trim()).not.toBe("");
        }
      });

      it("passes validation with its preview and each fit fixture", () => {
        expect(problemsOf(record, record.preview)).toEqual([]);
        for (const fixture of record.tests.fit as readonly Fixture[]) expect(problemsOf(record, fixture)).toEqual([]);
      });

      it("gives a problem at the field of each misfit fixture", () => {
        expect(record.tests.misfit.length).toBeGreaterThan(0);
        for (const misfit of record.tests.misfit as readonly (Fixture & { field: string })[]) {
          expect(problemsOf(record, misfit), `The misfit fixture for ${misfit.field} gives no problem there.`).toContain(misfit.field);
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
