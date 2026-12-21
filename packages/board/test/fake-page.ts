// The fake page of the tests of the board component. No entry of the package imports this file.
// It has no layout. It counts the listeners, so a test can prove that `destroy` removes each one.

type Listener = (event: FakeEvent) => void;

/** The event that a test sends: it goes from its target up through the parents, like a bubbling DOM event. */
export interface FakeEvent {
  readonly type: string;
  readonly target: FakeElement;
  prevented: boolean;
  preventDefault(): void;
  readonly [field: string]: unknown;
}

/** An element of the fake page. */
export class FakeElement {
  readonly attributes: Map<string, string> = new Map();
  children: (FakeElement | string)[] = [];
  parentElement: FakeElement | null = null;
  value = "";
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
  get textContent(): string {
    return this.children.map((child) => (typeof child === "string" ? child : child.textContent)).join("");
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
    this.children.push(...items);
  }
  removeChild(child: FakeElement): void {
    this.children = this.children.filter((c) => c !== child);
    child.parentElement = null;
  }
  replaceChildren(...items: (FakeElement | string)[]): void {
    for (const child of this.children) if (typeof child !== "string") child.parentElement = null;
    this.children = [];
    this.append(...items);
  }
  remove(): void {
    this.parentElement?.removeChild(this);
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
    return { left: 0, top: 0, width: 0, height: 0 };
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
      preventDefault() {
        this.prevented = true;
      },
      ...init,
    };
    for (let at: FakeElement | null = this; at !== null; at = at.parentElement) for (const listener of [...(at.listeners.get(type) ?? [])]) listener(event);
    return event;
  }
  /** This function gives each element at or below this element for which `test` is true. */
  find(test: (element: FakeElement) => boolean): FakeElement[] {
    const below = this.children.filter((child): child is FakeElement => typeof child !== "string");
    return [...(test(this) ? [this] : []), ...below.flatMap((child) => child.find(test))];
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

/** This function counts the listeners of an element and of each element below it. */
export function listenerCount(element: FakeElement): number {
  return element.find(() => true).reduce((sum, e) => sum + [...e.listeners.values()].reduce((n, set) => n + set.size, 0), 0);
}
