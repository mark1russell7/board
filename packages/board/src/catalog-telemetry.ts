/**
 * The telemetry of the board component: one span and two metric points for each render, one span for each gesture, and the logger of the warnings.
 *
 * The types follow the type `MountInput` of the entry `/catalog` of `@mark1russell7/splay`: an OpenTelemetry tracer and meter fit them.
 * This module imports no package, so a page with no bundler loads it. With no tracer and no meter, a render records nothing.
 * No signal holds the title of a board or the text of a shape.
 */

/** The scope of the tracer and the meter of the board component. */
export const BOARD_SCOPE = "@mark1russell7/board";

/** The name of the span of one render of a board. */
export const BOARD_RENDER_SPAN = "board.render";

/** The name of the span of one gesture of a person: a drag or a pinch from its start to its end. */
export const BOARD_GESTURE_SPAN = "board.gesture";

/** The names of the attributes of the span of a gesture. */
export const BOARD_GESTURE_ATTRIBUTES = {
  /** The kind of the gesture: `move`, `resize`, `arrow`, `place`, `pan` or `pinch`. */
  kind: "board.gesture.kind",
  /** The outcome of the gesture: `done` or `cancelled`. */
  outcome: "board.gesture.outcome",
  /** The count of the live previews of the gesture. */
  previews: "board.gesture.previews",
} as const;

/** The names of the metrics of the render of a board. */
export const BOARD_METRICS = {
  /** The count of the renders, by cause, state and type of error. */
  renders: "board.renders",
  /** The time of one render in seconds, by cause, state and type of error. */
  duration: "board.render.duration",
} as const;

/** The names of the attributes of the span and of the metric points of a render. */
export const BOARD_RENDER_ATTRIBUTES = {
  /** The cause of the render: `create`, `data`, `props`, `select`, `preview` or `view`. */
  cause: "board.render.cause",
  /** The state of the board after the render: `ready`, `empty` or `fault`. */
  state: "board.render.state",
  /** The count of the shapes that the render draws. Only the span has it. */
  marks: "board.render.marks",
  /** The type of the error of a render that throws. */
  error: "error.type",
} as const;

/** The names of the attributes of the log records of the board component. */
export const BOARD_LOG_ATTRIBUTES = {
  /** The path of the first bad field of the rows, for example `shapes.2.layer`. */
  path: "board.problem.path",
  /** The count of the problems of the rows. */
  count: "board.problem.count",
} as const;

/** The body of the warning about rows that the board cannot draw. */
export const BOARD_ROWS_MESSAGE = "The board does not draw its rows.";

/**
 * The cause of a render: the first render, new rows, new props, a new selection, a live preview of a gesture, or a new viewport.
 * A preview and a new viewport come many times in one second. They give metric points and no span. The span of the gesture has the count of the previews.
 */
export type BoardRenderCause = "create" | "data" | "props" | "select" | "preview" | "view";

/** The kind of a gesture of a person. */
export type BoardGesture = "move" | "resize" | "arrow" | "place" | "pan" | "pinch";

/** The attributes of a span or a metric point. */
export type BoardAttributes = Readonly<Record<string, string | number>>;

/** The logger of the warnings of the board. The logger of `diagnostics` of `@mark1russell7/otel-ts/log` fits it. */
export interface BoardLogger {
  /** This function records one warning with its attributes. It does not throw. */
  warn(message: string, attributes: Readonly<Record<string, string>>): void;
}

/** The part of an OpenTelemetry span that the board uses. */
export interface BoardSpan {
  setAttributes(attributes: BoardAttributes): unknown;
  setStatus(status: { readonly code: number; readonly message?: string }): unknown;
  recordException(exception: Error | string): unknown;
  end(): void;
}

/** The part of an OpenTelemetry tracer that the board uses. */
export interface BoardTracer {
  startSpan(name: string, options?: { readonly attributes?: BoardAttributes }): BoardSpan;
}

/** The part of an OpenTelemetry counter that the board uses. */
export interface BoardCounter {
  add(value: number, attributes?: BoardAttributes): void;
}

/** The part of an OpenTelemetry histogram that the board uses. */
export interface BoardHistogram {
  record(value: number, attributes?: BoardAttributes): void;
}

/** The description of a metric. */
export interface BoardMetricOptions {
  readonly unit?: string;
  readonly description?: string;
  readonly advice?: { readonly explicitBucketBoundaries?: number[] };
}

/** The part of an OpenTelemetry meter that the board uses. */
export interface BoardMeter {
  createCounter(name: string, options?: BoardMetricOptions): BoardCounter;
  createHistogram(name: string, options?: BoardMetricOptions): BoardHistogram;
}

/** The tracer and the meter of a page. */
export interface BoardTelemetry {
  readonly tracer?: BoardTracer | undefined;
  readonly meter?: BoardMeter | undefined;
}

/** The facts of a render, from the view: the state of the board and the count of the shapes. */
export interface BoardRenderFacts {
  readonly state: "ready" | "empty" | "fault";
  readonly marks: number;
}

/** This function records one render around `run`. An error of `run` goes to the caller after its record. */
export type BoardRender = (cause: BoardRenderCause, run: () => BoardRenderFacts) => void;

/** The code of the status of a span with an error, as `SpanStatusCode.ERROR` of OpenTelemetry. */
const STATUS_ERROR = 2;

/** The limits of the buckets of the time of a render, in seconds: from 0.1 ms to 1 s. */
const RENDER_BUCKETS = [0.0001, 0.0005, 0.001, 0.0025, 0.005, 0.01, 0.0167, 0.025, 0.05, 0.1, 0.25, 0.5, 1];

/** This function starts `step`, and an error of the telemetry does not stop the board. */
function safe<T>(step: () => T): T | undefined {
  try {
    return step();
  } catch {
    return undefined;
  }
}

interface Instruments {
  readonly renders: BoardCounter;
  readonly duration: BoardHistogram;
}

/** The instruments of a meter. A meter gets its instruments one time. */
const made = new WeakMap<BoardMeter, Instruments>();

function instrumentsOf(meter: BoardMeter): Instruments {
  let instruments = made.get(meter);
  if (instruments === undefined) {
    instruments = {
      renders: meter.createCounter(BOARD_METRICS.renders, { unit: "{render}", description: "The renders of the boards, by cause, state and type of error" }),
      duration: meter.createHistogram(BOARD_METRICS.duration, {
        unit: "s",
        description: "The time of one render of a board, by cause, state and type of error",
        advice: { explicitBucketBoundaries: RENDER_BUCKETS },
      }),
    };
    made.set(meter, instruments);
  }
  return instruments;
}

/** This function gives the low-cardinality type of an error: the name of an `Error`, or `_OTHER`. */
const errorType = (error: unknown): string => (error instanceof Error ? error.name : "_OTHER");

/**
 * This function gives the function that records each render of one board.
 * Each render gets one span and one point of each metric. The span has the count of the shapes.
 * A live preview and a new viewport get only the metric points, because they come many times in one second.
 */
export function renderTelemetry(telemetry: BoardTelemetry | undefined): BoardRender {
  const { tracer, meter } = telemetry ?? {};
  if (tracer === undefined && meter === undefined) return (_cause, run) => void run();
  const instruments = meter === undefined ? undefined : safe(() => instrumentsOf(meter));
  return (cause, run) => {
    const start: BoardAttributes = { [BOARD_RENDER_ATTRIBUTES.cause]: cause };
    const span = cause === "preview" || cause === "view" ? undefined : safe(() => tracer?.startSpan(BOARD_RENDER_SPAN, { attributes: start }));
    const started = performance.now();
    let point: BoardAttributes = start;
    try {
      const facts = run();
      point = { ...start, [BOARD_RENDER_ATTRIBUTES.state]: facts.state };
      safe(() => span?.setAttributes({ [BOARD_RENDER_ATTRIBUTES.state]: facts.state, [BOARD_RENDER_ATTRIBUTES.marks]: facts.marks }));
    } catch (error) {
      point = { ...start, [BOARD_RENDER_ATTRIBUTES.error]: errorType(error) };
      safe(() => {
        span?.recordException(error instanceof Error ? error : String(error));
        span?.setStatus({ code: STATUS_ERROR, message: error instanceof Error ? error.message : String(error) });
        span?.setAttributes({ [BOARD_RENDER_ATTRIBUTES.error]: errorType(error) });
      });
      throw error;
    } finally {
      const seconds = (performance.now() - started) / 1000;
      safe(() => instruments?.renders.add(1, point));
      safe(() => instruments?.duration.record(seconds, point));
      safe(() => span?.end());
    }
  };
}

/** The record of one gesture that is in work. */
export interface GestureRecord {
  /** This function counts one live preview. */
  preview(): void;
  /** This function ends the span of the gesture. */
  end(outcome: "done" | "cancelled"): void;
}

/** This function starts the span of one gesture. With no tracer, it records nothing. */
export function gestureTelemetry(telemetry: BoardTelemetry | undefined, kind: BoardGesture): GestureRecord {
  const span = safe(() => telemetry?.tracer?.startSpan(BOARD_GESTURE_SPAN, { attributes: { [BOARD_GESTURE_ATTRIBUTES.kind]: kind } }));
  let previews = 0;
  return {
    preview: () => void (previews += 1),
    end: (outcome) => {
      safe(() => span?.setAttributes({ [BOARD_GESTURE_ATTRIBUTES.outcome]: outcome, [BOARD_GESTURE_ATTRIBUTES.previews]: previews }));
      safe(() => span?.end());
    },
  };
}
