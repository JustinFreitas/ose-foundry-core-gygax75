import { afterEach, describe, expect, it, vi } from "vitest";
import { OSECombat } from "../combat";
import { OSECombatant } from "../combatant";

const makeCombatant = (
  id: string,
  {
    name = id,
    initiative = 4,
    disposition = 1,
    hasPlayerOwner = false,
    groupName = "green",
    isDefeated = false,
    isFast = false,
    isSlow = false,
    isRetainer = false,
  } = {},
) => ({
  id,
  name,
  initiative,
  disposition,
  hasPlayerOwner,
  isDefeated,
  isFast,
  isSlow,
  group: { name: groupName, initiative },
  actor: { system: { retainer: { enabled: isRetainer } } },
});

describe("OSECombatant.isDefeated (OSE2026-001)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const evalDefeated = (type: string, hp: number, defeated = false) => {
    const obj = new OSECombatant({} as never, {} as never);
    Object.defineProperty(obj, "defeated", { value: defeated, configurable: true });
    Object.defineProperty(obj, "actor", { value: { type, system: { hp: { value: hp } } }, configurable: true });
    return obj.isDefeated;
  };

  it("marks characters defeated only at <= -10 HP when deathsDoor is true", () => {
    vi.spyOn(game.settings, "get").mockImplementation((_ns, key) => key === "deathsDoor");
    expect(evalDefeated("character", 0)).toBe(false);
    expect(evalDefeated("character", -3)).toBe(false);
    expect(evalDefeated("character", -9)).toBe(false);
    expect(evalDefeated("character", -10)).toBe(true);
    expect(evalDefeated("monster", 0)).toBe(true);
    expect(evalDefeated("character", 5, true)).toBe(true);
  });

  it("marks characters defeated at <= 0 HP when deathsDoor is false", () => {
    vi.spyOn(game.settings, "get").mockImplementation(() => false);
    expect(evalDefeated("character", 0)).toBe(true);
    expect(evalDefeated("character", 1)).toBe(false);
  });
});

describe("OSECombat._sortCombatants tie-breaker (GYGAX-004)", () => {
  it("prioritizes Friendly / PC combatants over Hostile groups before group color index", () => {
    const combat = Object.create(OSECombat.prototype) as OSECombat;
    const hostileRed = makeCombatant("h1", {
      name: "Goblin",
      initiative: 4,
      disposition: -1,
      hasPlayerOwner: false,
      groupName: "red",
    });
    const friendlyBlue = makeCombatant("p1", {
      name: "Fighter",
      initiative: 4,
      disposition: 1,
      hasPlayerOwner: true,
      groupName: "blue",
    });

    const sorted = [hostileRed, friendlyBlue].sort((a, b) => combat._sortCombatants(a as never, b as never));
    expect(sorted[0]?.id).toBe("p1");
  });

  it("still keeps fast ahead of normal and slow behind normal on equal initiative", () => {
    const combat = Object.create(OSECombat.prototype) as OSECombat;
    const fastHostile = makeCombatant("f1", { initiative: 4, disposition: -1, groupName: "fast", isFast: false });
    const normalFriendly = makeCombatant("n1", {
      initiative: 4,
      disposition: 1,
      hasPlayerOwner: true,
      groupName: "blue",
    });
    const slowFriendly = makeCombatant("s1", {
      initiative: 4,
      disposition: 1,
      hasPlayerOwner: true,
      groupName: "slow",
    });

    const sorted = [slowFriendly, normalFriendly, fastHostile].sort((a, b) =>
      combat._sortCombatants(a as never, b as never),
    );
    expect(sorted.map((c) => c.id)).toEqual(["f1", "n1", "s1"]);
  });
});
