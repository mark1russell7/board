/**
 * The block kinds of an AI system: the parts that a person draws to design and discuss one, and the links for calls and data.
 *
 * - A call goes from a part that acts to a part that answers. A model, a data store and a queue do not start a call.
 * - A data store and a queue also do not get a call. Data goes to them and comes from them.
 * - Data can go between each two parts.
 */

import type { BlockCatalog } from "./blocks.ts";

/** The catalog of the parts of an AI system. Its id is `systems`. */
export const SYSTEMS: BlockCatalog = {
  id: "systems",
  name: "AI system",
  blocks: [
    { id: "systems/agent", name: "Agent", about: "It gets a goal, decides the next step, and uses a model and tools.", color: "purple", outline: "rounded", icon: "M5 9h14v10H5z M12 9V5 M10 5h4 M9 13v2 M15 13v2" },
    { id: "systems/model", name: "Model", about: "It answers a request: a language model, or a model for images or sound.", color: "blue", outline: "rounded", icon: "M12 3l8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5 M12 12v9" },
    { id: "systems/tool", name: "Tool", about: "One thing that an agent can do, for example a search or a command.", color: "orange", outline: "rect", icon: "M14 6a4 4 0 015-1l-3 3 1 1 3-3a4 4 0 01-5 5l-8 8-2-2 8-8a4 4 0 011-3z" },
    { id: "systems/skill", name: "Skill", about: "Written instructions that tell an agent how to do one kind of work.", color: "yellow", outline: "rect", icon: "M5 4h10a4 4 0 014 4v12H9a4 4 0 01-4-4z M9 9h6 M9 13h6" },
    { id: "systems/workflow", name: "Workflow", about: "Fixed steps in a fixed order, with no decision of a model between them.", color: "green", outline: "rounded", icon: "M4 5h6v5H4z M14 14h6v5h-6z M7 10v6h7" },
    { id: "systems/data-store", name: "Data store", about: "It keeps data: a database, files or an index.", color: "blue", outline: "rect", icon: "M5 6c0-4 14-4 14 0s-14 4-14 0z M5 6v12c0 4 14 4 14 0V6 M5 12c0 4 14 4 14 0" },
    { id: "systems/queue", name: "Queue", about: "It holds messages or jobs until a part takes them.", color: "green", outline: "rect", icon: "M4 7h4v10H4z M10 7h4v10h-4z M16 7h4v10h-4z" },
    { id: "systems/person", name: "Person", about: "A person who asks, approves or reads.", color: "pink", outline: "rounded", icon: "M12 4a4 4 0 100 8 4 4 0 000-8z M5 20c0-8 14-8 14 0" },
    { id: "systems/service", name: "Outside service", about: "A system of others that this system uses through its API.", color: "orange", outline: "rounded", icon: "M7 18a4 4 0 010-8 5 5 0 0110-1 4.5 4.5 0 010 9z" },
  ],
  links: [
    {
      id: "systems/call",
      name: "Call",
      about: "One part asks another part to do something, and gets an answer.",
      dashed: false,
      from: ["systems/agent", "systems/tool", "systems/skill", "systems/workflow", "systems/person", "systems/service"],
      to: ["systems/agent", "systems/model", "systems/tool", "systems/skill", "systems/workflow", "systems/person", "systems/service"],
    },
    { id: "systems/data", name: "Data", about: "Data goes from one part to another part.", dashed: true },
  ],
};
