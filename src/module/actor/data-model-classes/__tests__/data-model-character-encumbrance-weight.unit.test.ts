import { describe, expect, it } from "vitest";
import OseDataModelCharacterEncumbranceComplete from "../data-model-character-encumbrance-complete";
import OseDataModelCharacterEncumbranceDetailed from "../data-model-character-encumbrance-detailed";

describe("Encumbrance weapon/armor/container quantity scaling (BUGFIX-002)", () => {
  const stackedItems = [
    { type: "weapon", system: { weight: 10, quantity: { value: 3, max: 0 } } },
    { type: "weapon", system: { weight: 10, quantity: { value: 0, max: 0 } } },
    { type: "weapon", system: { weight: 60, quantity: { value: null, max: 0 } } },
    { type: "armor", system: { weight: 100, quantity: { value: 2, max: 0 } } },
    { type: "armor", system: { weight: 600, quantity: { value: 0, max: 0 } } },
    { type: "container", system: { weight: 20, quantity: { value: 0, max: 0 } } },
    { type: "container", system: { weight: 5, quantity: { value: 2, max: 0 } } },
  ] as unknown as Item[];

  // 30 + 0 + 60 + 200 + 600 + 20 + 10 = 920
  it("scales weapon/armor/container weight by quantity in Complete encumbrance", () => {
    const enc = new OseDataModelCharacterEncumbranceComplete(2400, stackedItems);
    expect(enc.value).toBe(920);
  });

  it("scales weapon/armor/container weight by quantity in Detailed encumbrance", () => {
    const enc = new OseDataModelCharacterEncumbranceDetailed(2400, stackedItems);
    expect(enc.value).toBe(920);
  });

  it("prefers system.cumulativeWeight when present", () => {
    const items = [
      { type: "weapon", system: { weight: 50, quantity: { value: 2, max: 10 }, cumulativeWeight: 10 } },
    ] as unknown as Item[];
    expect(new OseDataModelCharacterEncumbranceComplete(2400, items).value).toBe(10);
    expect(new OseDataModelCharacterEncumbranceDetailed(2400, items).value).toBe(10);
  });
});
