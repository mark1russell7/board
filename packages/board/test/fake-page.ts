// The fake page of the tests of the board component. No entry of the package imports this file.
// It has no layout. It counts the listeners, so a test can prove that `destroy` removes each one.

type Listener = (event: FakeEvent) => void;

/** The event that a test sends: it goes from its target up through the parents, like a bubbling DOM event. */
export interface FakeEvent {
  readonly type: string;
  readonly target: FakeElement;
  prevented: boolean;
  stopped: boolean;
  preventDefault(): void;
  stopPropagation(): void;
  readonly [field: string]: unknown;
}

/** An element of the fake page. */
export class FakeElement {
  readonly attributes: Map<string, string> = new Map();
  nodes: (FakeElement | string)[] = [];
  parentElement: FakeElement | null = null;
  value = "";
  readonly style: Record<string, string> = {};
  /** The place and the size of the element on the screen. A test sets it. */
  box: { left: number; top: number; width: number; height: number } = { left: 0, top: 0, width: 0, height: 0 };
  /** The pointers that the element captured. */
  readonly captured: Set<number> = new Set();
  readonly listeners: Map<string, Set<Listener>> = new Map();
  readonly page: FakePage;
  readonly tag: string;
  constructor(page: FakePage, tag: string) {
    this.page = page;
    this.tag = tag;
  }
  get ownerDocument(): FakePage {
    return this.page;
  }
  get tagName(): string {
    return this.tag;
  }
  get children(): FakeElement[] {
    return this.nodes.filter((node): node is FakeElement => typeof node !== "string");
  }
  getAttributeNames(): string[] {
    return [...this.attributes.keys()];
  }
  get textContent(): string {
    return this.nodes.map((child) => (typeof child === "string" ? child : child.textContent)).join("");
  }
  set textContent(text: string) {
    this.replaceChildren(...(text === "" ? [] : [text]));
  }
  append(...items: (FakeElement | string)[]): void {
    for (const item of items) {
      if (typeof item === "string") continue;
      item.parentElement?.removeChild(item);
      item.parentElement = this;
    }
    this.nodes.push(...items);
  }
  removeChild(child: FakeElement): void {
    this.nodes = this.nodes.filter((c) => c !== child);
    child.parentElement = null;
  }
  replaceChildren(...items: (FakeElement | string)[]): void {
    for (const child of this.children) child.parentElement = null;
    this.nodes = [];
    this.append(...items);
  }
  remove(): void {
    this.parentElement?.removeChild(this);
  }
  replaceWith(next: FakeElement): void {
    const parent = this.parentElement;
    if (parent === null) return;
    parent.nodes = parent.nodes.map((child) => (child === this ? next : child));
    this.parentElement = null;
    next.parentElement = parent;
  }
  contains(other: FakeElement | null): boolean {
    for (let at = other; at !== null; at = at.parentElement) if (at === this) return true;
    return false;
  }
  /** This function knows only the selector of one attribute, for example `[data-run]`. */
  querySelectorAll(selector: string): FakeElement[] {
    const name = selector.slice(1, -1);
    return this.find((e) => e !== this && e.attributes.has(name));
  }
  setPointerCapture(id: number): void {
    this.captured.add(id);
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  addEventListener(type: string, listener: Listener): void {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }
  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return this.box;
  }
  focus(): void {
    this.page.activeElement = this;
  }
  /** This function sends an event to this element. It bubbles to the parents. It gives the event. */
  dispatch(type: string, init: Record<string, unknown> = {}): FakeEvent {
    const event: FakeEvent = {
      type,
      target: this,
      prevented: false,
      stopped: false,
      preventDefault() {
        this.prevented = true;
      },
      stopPropagation() {
        this.stopped = true;
      },
      ...init,
    };
    // The page has only capture listeners, so they run first.
    for (const listener of [...(this.page.listeners.get(type) ?? [])]) listener(event);
    if (event.stopped) return event;
    for (let at: FakeElement | null = this; at !== null; at = at.parentElement) for (const listener of [...(at.listeners.get(type) ?? [])]) listener(event);
    return event;
  }
  /** This function gives each element at or below this element for which `test` is true. */
  find(test: (element: FakeElement) => boolean): FakeElement[] {
    return [...(test(this) ? [this] : []), ...this.children.flatMap((child) => child.find(test))];
  }
  /** This function gives each element at or below this element with the class `name`. */
  byClass(name: string): FakeElement[] {
    return this.find((e) => (e.getAttribute("class") ?? "").split(" ").includes(name));
  }
  /** This function gives each element at or below this element with the tag. */
  byTag(tag: string): FakeElement[] {
    return this.find((e) => e.tag === tag);
  }
}

/** The page of the fake elements. */
export class FakePage {
  activeElement: FakeElement | null = null;
  readonly listeners: Map<string, Set<Listener>> = new Map();
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, (this.listeners.get(type) ?? new Set<Listener>()).add(listener));
  }
  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }
  createElement(tag: string): FakeElement {
    return new FakeElement(this, tag);
  }
  createElementNS(_namespace: string, tag: string): FakeElement {
    return new FakeElement(this, tag);
  }
}

/** This function makes a page with one host element. */
export function fakeHost(): FakeElement {
  const page = new FakePage();
  return page.createElement("div");
}

/** This function counts the listeners of the page, of an element and of each element below it. */
export function listenerCount(element: FakeElement): number {
  return [element.page, ...element.find(() => true)].reduce((sum, e) => sum + [...e.listeners.values()].reduce((n, set) => n + set.size, 0), 0);
}
