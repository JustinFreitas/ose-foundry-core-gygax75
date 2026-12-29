import { describe, expect, it, vi } from "vitest";
import OseDice from "../helpers-dice.js";
import registerSettings from "../settings";
import OseActor from "./entity";

type ActorCtor = new (data?: Record<string, unknown>) => OseActor;
const createActor = (data: Record<string, unknown> = {}): OseActor => new (OseActor as unknown as ActorCtor)(data);

interface DialogButtonOption {
  action?: string;
}

describe("OseActor Hit Dice, Creature Groups & Class Item Gating (Gygax '75)", () => {
  it("opens a DialogV2 for characters with Single Level and All Levels buttons and returns a Promise", async () => {
    const actor = createActor({
      id: "char-1",
      type: "character",
      system: {
        hp: { hd: "1d8" },
        details: { level: 1 },
        scores: { con: { mod: 0 } },
      },
    });

    let closeHandler: (() => void) | undefined;
    const dialogSpy = vi.spyOn(foundry.applications.api, "DialogV2").mockImplementation(function (
      this: Record<string, unknown>,
      opts: Record<string, unknown>,
    ) {
      this.options = opts;
      this.addEventListener = (ev: string, fn: () => void) => {
        if (ev === "close") closeHandler = fn;
      };
      this.render = vi.fn().mockReturnValue(this);
    } as unknown as typeof foundry.applications.api.DialogV2);

    try {
      const pending = actor.rollHitDice();
      expect(pending).toBeInstanceOf(Promise);
      expect(dialogSpy).toHaveBeenCalledTimes(1);

      const options = dialogSpy.mock.calls[0]?.[0] as unknown as {
        classes: string[];
        position: { width: number; height: string };
        buttons: DialogButtonOption[];
      };
      expect(options.classes).toContain("ose");
      expect(options.classes).toContain("dialog");
      expect(options.position).toEqual({ width: 400, height: "auto" });
      expect(options.buttons.some((b) => b.action === "single")).toBe(true);
      expect(options.buttons.some((b) => b.action === "all")).toBe(true);

      closeHandler?.();
      await expect(pending).resolves.toBe(false);
    } finally {
      dialogSpy.mockRestore();
    }
  });

  it("calculates correct roll formulas for standard progression (Levels 1-9) with min 1 HP per die", () => {
    let rolledParts: string[] = [];
    const rollSpy = vi.spyOn(OseDice, "Roll").mockImplementation(((data: { parts: string[] }) => {
      rolledParts = data.parts;
      return data;
    }) as never);

    try {
      const actorLvl1 = createActor({
        id: "char-lvl1",
        type: "character",
        system: {
          hp: { hd: "1d8" },
          details: { level: 1 },
          scores: { con: { mod: 1 } },
        },
      });

      actorLvl1.selectSingleOrAllHitDiceRoll({ hdRollType: "single" });
      expect(rolledParts[0]).toBe("max(1d8 + 1, 1)");

      actorLvl1.selectSingleOrAllHitDiceRoll({ hdRollType: "all" });
      expect(rolledParts[0]).toBe("max(1d8 + 1, 1)");

      const actorLvl3 = createActor({
        id: "char-lvl3",
        type: "character",
        system: {
          hp: { hd: "3d8" },
          details: { level: 3 },
          scores: { con: { mod: -2 } },
        },
      });

      actorLvl3.selectSingleOrAllHitDiceRoll({ hdRollType: "single" });
      expect(rolledParts[0]).toBe("max(1d8 + -2, 1)");

      actorLvl3.selectSingleOrAllHitDiceRoll({ hdRollType: "all" });
      expect(rolledParts[0]).toBe("max(3d8 + -6, 3)");
    } finally {
      rollSpy.mockRestore();
    }
  });

  it("preserves flatBonus when baseDice < 8 (e.g. 2d6+2 and 1d6-1)", () => {
    let rolledParts: string[] = [];
    const rollSpy = vi.spyOn(OseDice, "Roll").mockImplementation(((data: { parts: string[] }) => {
      rolledParts = data.parts;
      return data;
    }) as never);

    try {
      const actor2d6Plus2 = createActor({
        id: "char-2d6plus2",
        type: "character",
        system: {
          hp: { hd: "2d6+2" },
          details: { level: 2 },
          scores: { con: { mod: 1 } },
        },
      });

      actor2d6Plus2.selectSingleOrAllHitDiceRoll({ hdRollType: "all" });
      expect(rolledParts[0]).toBe("max(2d6 + 2, 2) + 2");

      actor2d6Plus2.selectSingleOrAllHitDiceRoll({ hdRollType: "single" });
      expect(rolledParts[0]).toBe("max(1d6 + 1, 1) + 1");

      const actor1d6Minus1 = createActor({
        id: "char-1d6minus1",
        type: "character",
        system: {
          hp: { hd: "1d6-1" },
          details: { level: 1 },
          scores: { con: { mod: 0 } },
        },
      });

      actor1d6Minus1.selectSingleOrAllHitDiceRoll({ hdRollType: "all" });
      expect(rolledParts[0]).toBe("max(1d6 + 0 - 1, 1)");
    } finally {
      rollSpy.mockRestore();
    }
  });

  it("calculates correct roll formulas for Name-Level progression (Level 10+, e.g. 9d8+2)", () => {
    let rolledParts: string[] = [];
    const rollSpy = vi.spyOn(OseDice, "Roll").mockImplementation(((data: { parts: string[] }) => {
      rolledParts = data.parts;
      return data;
    }) as never);

    try {
      const actorLvl10 = createActor({
        id: "char-lvl10",
        type: "character",
        system: {
          hp: { hd: "9d8+2" },
          details: { level: 10 },
          scores: { con: { mod: 2 } },
        },
      });

      actorLvl10.selectSingleOrAllHitDiceRoll({ hdRollType: "single" });
      expect(rolledParts[0]).toBe("2");

      actorLvl10.selectSingleOrAllHitDiceRoll({ hdRollType: "all" });
      expect(rolledParts[0]).toBe("max(9d8 + 18, 9) + 2");

      const actorLvl12 = createActor({
        id: "char-lvl12",
        type: "character",
        system: {
          hp: { hd: "9d8+6" },
          details: { level: 12 },
          scores: { con: { mod: 1 } },
        },
      });

      actorLvl12.selectSingleOrAllHitDiceRoll({ hdRollType: "single" });
      expect(rolledParts[0]).toBe("2");

      actorLvl12.selectSingleOrAllHitDiceRoll({ hdRollType: "all" });
      expect(rolledParts[0]).toBe("max(9d8 + 9, 9) + 6");
    } finally {
      rollSpy.mockRestore();
    }
  });

  it("clamps monster HD rolls and rollHP() to minimum 1 HP", async () => {
    let rolledParts: string[] = [];
    const rollSpy = vi.spyOn(OseDice, "Roll").mockImplementation(((data: { parts: string[] }) => {
      rolledParts = data.parts;
      return data;
    }) as never);

    try {
      const monster = createActor({
        id: "monster-1",
        type: "monster",
        system: {
          hp: { hd: "1d4-2" },
        },
      });

      monster.rollHitDice();
      expect(rolledParts[0]).toBe("max(1d4-2, 1)");

      const origRoll = globalThis.Roll;
      (globalThis as unknown as { Roll: unknown }).Roll = class {
        async evaluate() {
          return { total: -2 };
        }
      };
      const updateSpy = vi.spyOn(monster, "update").mockResolvedValue(monster);
      try {
        await monster.rollHP();
        expect(updateSpy).toHaveBeenCalledWith({ "system.hp": { max: 1, value: 1 } });
      } finally {
        (globalThis as unknown as { Roll: unknown }).Roll = origRoll;
      }
    } finally {
      rollSpy.mockRestore();
    }
  });

  it("warns and aborts if Hit Dice formula is invalid", () => {
    const actor = createActor({
      id: "char-invalid",
      type: "character",
      system: {
        hp: { hd: "invalid-formula" },
        details: { level: 1 },
      },
    });

    const warnSpy = vi.spyOn(ui.notifications, "warn").mockImplementation((() => ({})) as never);

    try {
      const result = actor.selectSingleOrAllHitDiceRoll({ hdRollType: "single" });
      expect(result).toBeUndefined();
      expect(warnSpy).toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  describe("matchesCreatureGroup word boundaries & HTML stripping", () => {
    it("matches whole creature words and plurals while rejecting substring and biography false positives", () => {
      // Positive matches
      expect(OseActor.matchesCreatureGroup({ name: "Orc Chieftain" }, "giants")).toBe(true);
      expect(OseActor.matchesCreatureGroup({ name: "Black Orcs" }, "orc")).toBe(true);
      expect(OseActor.matchesCreatureGroup({ name: "Shadow" }, "undead")).toBe(true);
      expect(OseActor.matchesCreatureGroup({ name: "Bog Mummies" }, "undead")).toBe(true);
      expect(OseActor.matchesCreatureGroup({ name: "Dire Wolf" }, "wolves")).toBe(true);
      expect(OseActor.matchesCreatureGroup({ name: "Winter Wolves" }, "wolves")).toBe(true);
      expect(
        OseActor.matchesCreatureGroup(
          { name: "Sir Morvain", system: { details: { creatureType: "<b>Undead</b>" } } },
          "undead",
        ),
      ).toBe(true);

      // False-positive rejections ("orc" inside sorcerer/torchbearer/porcupine, "shadow" in Thief bio/CSS)
      expect(OseActor.matchesCreatureGroup({ name: "Human Sorcerer" }, "giants")).toBe(false);
      expect(OseActor.matchesCreatureGroup({ name: "Torchbearer" }, "orc")).toBe(false);
      expect(OseActor.matchesCreatureGroup({ name: "Giant Porcupine" }, "orc")).toBe(false);
      expect(OseActor.matchesCreatureGroup({ name: "Wolverine" }, "wolves")).toBe(false);
      expect(
        OseActor.matchesCreatureGroup(
          {
            name: "Garrett",
            system: {
              details: {
                class: "Thief",
                biography: '<p style="box-shadow: 0 0 4px #000">Hides in shadows on 1-2 in 6.</p>',
              },
            },
          },
          "undead",
        ),
      ).toBe(false);
    });
  });

  describe("enableClassItems setting gate", () => {
    it("routes getExperience to system.details.xp.value and blocks addClass/setRace when enableClassItems is false", async () => {
      await game.settings.set("ose" as "core", "enableClassItems" as never, false as never);

      const residualClass = { id: "cls-1", system: { key: "fighter", level: 1, xp: 0, tables: [] } };
      const actor = createActor({
        id: "char-legacy",
        name: "Aldous",
        type: "character",
        system: {
          classes: [residualClass],
          details: { xp: { value: 100, bonus: 10 } },
        },
      });

      const updateSpy = vi.spyOn(actor, "update").mockResolvedValue(actor);
      const embedSpy = vi.fn().mockResolvedValue([]);
      (actor as unknown as { updateEmbeddedDocuments: typeof embedSpy }).updateEmbeddedDocuments = embedSpy;

      await actor.getExperience(200);
      expect(embedSpy).not.toHaveBeenCalled();
      expect(updateSpy).toHaveBeenCalledWith({ "system.details.xp.value": 320 });

      const addedClass = await actor.addClass({ name: "Fighter", type: "class", system: {} });
      const addedRace = await actor.setRace({ name: "Dwarf", type: "race", system: {} });
      expect(addedClass).toBeUndefined();
      expect(addedRace).toBeUndefined();
    });

    it("allows OseActor.prototype.getRollData() on an unbranded receiver during super() construction", async () => {
      const unbrandedReceiver = {
        type: "character",
        system: {
          classes: [
            {
              id: "cls-thief",
              system: {
                key: "thief",
                level: 1,
                tables: [{ key: "skills", columns: ["hs"], rows: [[10]] }],
              },
            },
          ],
        },
      };

      await game.settings.set("ose" as "core", "enableClassItems" as never, false as never);
      expect(() => OseActor.prototype.getRollData.call(unbrandedReceiver)).not.toThrow();
      expect(OseActor.prototype.getRollData.call(unbrandedReceiver)).not.toHaveProperty("classTables");

      await game.settings.set("ose" as "core", "enableClassItems" as never, true as never);
      const rollData = OseActor.prototype.getRollData.call(unbrandedReceiver) as {
        classTables?: Record<string, Record<string, unknown>>;
      };
      expect(rollData.classTables?.thief).toBeDefined();

      await game.settings.set("ose" as "core", "enableClassItems" as never, false as never);
    });
  });

  describe("Settings defaults & OSE 2026 / Gygax '75 regressions", () => {
    it("registers deathsDoor=true and rerollLowHitDice=true as defaults", () => {
      const registerSpy = vi.spyOn(game.settings, "register").mockImplementation((() => {}) as never);
      try {
        registerSettings();
        const calls = registerSpy.mock.calls as Array<[string, string, { default?: unknown }]>;
        const reroll = calls.find(([, key]) => key === "rerollLowHitDice");
        const deathsDoor = calls.find(([, key]) => key === "deathsDoor");
        expect(reroll?.[2]?.default).toBe(true);
        expect(deathsDoor?.[2]?.default).toBe(true);
      } finally {
        registerSpy.mockRestore();
      }
    });

    it("applies rerollLowHdOn() in selectSingleOrAllHitDiceRoll at level 1 only (GYGAX-008)", async () => {
      await game.settings.set("ose" as "core", "rerollLowHitDice" as never, true as never);
      let rolledParts: string[] = [];
      const rollSpy = vi.spyOn(OseDice, "Roll").mockImplementation(((data: { parts: string[] }) => {
        rolledParts = data.parts;
        return data;
      }) as never);

      try {
        const lvl1 = createActor({
          id: "char-rr-1",
          type: "character",
          system: { hp: { hd: "1d8" }, details: { level: 1 }, scores: { con: { mod: 1 } } },
        });
        lvl1.selectSingleOrAllHitDiceRoll({ hdRollType: "single" });
        expect(rolledParts[0]).toBe("max(1d8rr<3 + 1, 1)");

        const lvl1Flat = createActor({
          id: "char-rr-flat",
          type: "character",
          system: { hp: { hd: "1d6-1" }, details: { level: 1 }, scores: { con: { mod: 0 } } },
        });
        lvl1Flat.selectSingleOrAllHitDiceRoll({ hdRollType: "all" });
        expect(rolledParts[0]).toBe("max(1d6rr<3 + 0 - 1, 1)");

        const lvl1D2 = createActor({
          id: "char-rr-d2",
          type: "character",
          system: { hp: { hd: "1d2" }, details: { level: 1 }, scores: { con: { mod: 0 } } },
        });
        lvl1D2.selectSingleOrAllHitDiceRoll({ hdRollType: "single" });
        expect(rolledParts[0]).toBe("max(1d2 + 0, 1)");

        const lvl2 = createActor({
          id: "char-rr-2",
          type: "character",
          system: { hp: { hd: "2d8" }, details: { level: 2 }, scores: { con: { mod: 1 } } },
        });
        lvl2.selectSingleOrAllHitDiceRoll({ hdRollType: "single" });
        expect(rolledParts[0]).toBe("max(1d8 + 1, 1)");
      } finally {
        rollSpy.mockRestore();
      }
    });

    it("clamps PC HP to [-10, max] and posts Death's Door notes when deathsDoor is true (OSE2026-001)", async () => {
      await game.settings.set("ose" as "core", "deathsDoor" as never, true as never);
      const chatSpy = vi.spyOn(ChatMessage, "create").mockResolvedValue({} as never);
      chatSpy.mockClear();

      try {
        const pc = createActor({
          id: "pc-dd",
          name: "Alden",
          type: "character",
          system: { hp: { value: 4, max: 10 } },
        });
        const pcHp = (pc.system as unknown as { hp: { value: number; max: number } }).hp;
        const updateSpy = vi.spyOn(pc, "update").mockResolvedValue(pc);
        const lastChatContent = () => String((chatSpy.mock.calls.at(-1)?.[0] as { content?: unknown })?.content ?? "");

        await pc.applyDamage(6); // -> -2 (Hovering)
        expect(updateSpy).toHaveBeenLastCalledWith({ "system.hp.value": -2 });
        expect(lastChatContent()).toContain("hovering at death's door (-2 HP)");

        pcHp.value = -2;
        await pc.applyDamage(4); // -> -6 (Dying)
        expect(updateSpy).toHaveBeenLastCalledWith({ "system.hp.value": -6 });
        expect(lastChatContent()).toContain("is dying (-6 HP)");

        pcHp.value = -6;
        await pc.applyDamage(9); // -> clamped -10 (Dead)
        expect(updateSpy).toHaveBeenLastCalledWith({ "system.hp.value": -10 });
        expect(lastChatContent()).toContain("has died (-10 HP)");

        // Healing does not emit a Death's Door note
        const callsBeforeHeal = chatSpy.mock.calls.length;
        pcHp.value = -2;
        await pc.applyDamage(3, -1); // heal 3 -> +1
        expect(updateSpy).toHaveBeenLastCalledWith({ "system.hp.value": 1 });
        expect(chatSpy).toHaveBeenCalledTimes(callsBeforeHeal);

        // Monsters remain clamped at [0, max] with no Death's Door note
        const monster = createActor({
          id: "mon-dd",
          name: "Goblin",
          type: "monster",
          system: { hp: { value: 4, max: 4 } },
        });
        const monUpdateSpy = vi.spyOn(monster, "update").mockResolvedValue(monster);
        await monster.applyDamage(10);
        expect(monUpdateSpy).toHaveBeenCalledWith({ "system.hp.value": 0 });
        expect(chatSpy).toHaveBeenCalledTimes(callsBeforeHeal);

        // deathsDoor disabled clamps PCs at [0, max]
        await game.settings.set("ose" as "core", "deathsDoor" as never, false as never);
        pcHp.value = 4;
        await pc.applyDamage(10);
        expect(updateSpy).toHaveBeenLastCalledWith({ "system.hp.value": 0 });
        expect(chatSpy).toHaveBeenCalledTimes(callsBeforeHeal);
      } finally {
        chatSpy.mockRestore();
      }
    });

    it("wires tactical attack checkboxes without double-counting (OSE2026-002)", async () => {
      interface CapturedAttack {
        parts: Array<string | number>;
        data: { roll: Record<string, unknown> };
      }
      let captured: CapturedAttack | null = null;
      const rollSpy = vi.spyOn(OseDice, "Roll").mockImplementation(((payload: CapturedAttack) => {
        captured = payload;
        return payload;
      }) as never);

      try {
        const fighter = createActor({
          id: "fighter-tac",
          type: "character",
          system: {
            scores: { str: { mod: 1 }, dex: { mod: 0 } },
            thac0: { value: 19, bba: 0, mod: { melee: 0, missile: 0 } },
            config: {},
          },
        });
        fighter.rollAttack(
          { item: { system: { damage: "1d8" } } as never },
          { type: "melee", attackerBlinded: true, twoWeapons: true, skipDialog: true },
        );
        const cap = captured as CapturedAttack | null;
        expect(cap?.parts).toEqual(["1d20", 1, 1, -4]);
        expect(cap?.data.roll).toMatchObject({
          twoWeapons: true,
          defenderRetreating: false,
          attackerBlinded: true,
        });
      } finally {
        rollSpy.mockRestore();
      }

      const evaluatedFormulas: string[] = [];
      const origRoll = globalThis.Roll;
      (globalThis as unknown as { Roll: unknown }).Roll = class MockEvalRoll {
        formula: string;
        total = 10;
        dice = [{ results: [{ result: 10 }] }];
        constructor(formula: string) {
          this.formula = formula;
          evaluatedFormulas.push(formula);
        }
        async evaluate() {
          return this;
        }
        async render() {
          return `<div>${this.formula}</div>`;
        }
      };
      const configObj = CONFIG as unknown as Record<string, unknown>;
      const origSounds = configObj.sounds;
      configObj.sounds = { dice: "" };
      const origUserId = (game.user as unknown as Record<string, unknown>).id;
      (game.user as unknown as Record<string, unknown>).id = "u1";

      try {
        const sendAttack = OseDice.sendAttackRoll as (args: Record<string, unknown>) => Promise<unknown>;
        // Checkboxes enabled in dialog add +1, +2, -4
        await sendAttack({
          parts: ["1d20", 1],
          data: { roll: { type: "melee", dmg: ["1d8"], thac0: 19 } },
          form: {
            twoWeapons: { checked: true },
            defenderRetreating: { checked: true },
            attackerBlinded: { checked: true },
            bonus: { value: "" },
            rollMode: { value: "publicroll" },
          },
        });
        expect(evaluatedFormulas[0]).toBe("1d20+1+1+2+-4");

        // Pre-baked twoWeapons left checked -> no double count; unchecked -> cancels +1
        evaluatedFormulas.length = 0;
        await sendAttack({
          parts: ["1d20", 1, 1],
          data: { roll: { type: "melee", dmg: ["1d8"], thac0: 19, twoWeapons: true } },
          form: {
            twoWeapons: { checked: true },
            defenderRetreating: { checked: false },
            attackerBlinded: { checked: false },
            bonus: { value: "" },
            rollMode: { value: "publicroll" },
          },
        });
        expect(evaluatedFormulas[0]).toBe("1d20+1+1");

        evaluatedFormulas.length = 0;
        await sendAttack({
          parts: ["1d20", 1, 1],
          data: { roll: { type: "melee", dmg: ["1d8"], thac0: 19, twoWeapons: true } },
          form: {
            twoWeapons: { checked: false },
            bonus: { value: "" },
            rollMode: { value: "publicroll" },
          },
        });
        expect(evaluatedFormulas[0]).toBe("1d20+1+1+-1");

        // twoWeapons checkbox ignored on missile attack
        evaluatedFormulas.length = 0;
        await sendAttack({
          parts: ["1d20"],
          data: { roll: { type: "missile", dmg: ["1d6"], thac0: 19 } },
          form: {
            twoWeapons: { checked: true },
            defenderRetreating: { checked: true },
            bonus: { value: "" },
            rollMode: { value: "publicroll" },
          },
        });
        expect(evaluatedFormulas[0]).toBe("1d20+2");
      } finally {
        (globalThis as unknown as { Roll: unknown }).Roll = origRoll;
        configObj.sounds = origSounds;
        (game.user as unknown as Record<string, unknown>).id = origUserId;
      }
    });
  });
});
