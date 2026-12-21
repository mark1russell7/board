/**
 * The entry `/catalog`: the drawing board as a component of a catalog. It has the component record, the mount function that the record names,
 * and the telemetry of its renders and gestures. A page that shows a board loads the mount function. A page that lists the components loads only the record.
 *
 * - The props are the tools, the read-only flag and the label. The rows are one board document.
 * - Each change of a person is the event `change` with a typed `BoardChange`. The store of the document stays outside.
 */

import { BOARD_RECORD } from "./catalog-record.ts";
import type { BoardComponentRecord } from "./catalog-record.ts";

export { BOARD_RECORD, BOARD_SHAPE } from "./catalog-record.ts";
export type { BoardComponentRecord } from "./catalog-record.ts";
export { BOARD_TOOLS, NUDGE, mountBoard } from "./catalog-mount.ts";
export type { BoardChanged, BoardMount, BoardMountInput, BoardProps, BoardTool } from "./catalog-mount.ts";
export { BOARD_CSS } from "./catalog-view.ts";
export {
  BOARD_GESTURE_ATTRIBUTES, BOARD_GESTURE_SPAN, BOARD_LOG_ATTRIBUTES, BOARD_METRICS, BOARD_RENDER_ATTRIBUTES, BOARD_RENDER_SPAN, BOARD_ROWS_MESSAGE, BOARD_SCOPE, renderTelemetry,
} from "./catalog-telemetry.ts";
export type {
  BoardAttributes, BoardGesture, BoardLogger, BoardMeter, BoardRender, BoardRenderCause, BoardRenderFacts, BoardSpan, BoardTelemetry, BoardTracer,
} from "./catalog-telemetry.ts";

/** The component records of this package, one for each visual part. The contract test checks that each visual part has a record. */
export const BOARD_RECORDS: readonly BoardComponentRecord[] = [BOARD_RECORD];
