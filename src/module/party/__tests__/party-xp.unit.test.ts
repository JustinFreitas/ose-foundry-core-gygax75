import { afterEach, describe, expect, it } from "vitest";
import OsePartyXP from "../party-xp";

const makeActor = (id: string, share: number, hp: number) => ({
  id,
  type: "character",
  flags: { ose: { party: true } },
  system: { details: { xp: { share } }, hp: { value: hp } },
});

const makeElement = (total: number, ids: string[]) => {
  const inputs: Record<string, { value: string | number }> = {};
  for (const id of ids) inputs[id] = { value: "" };
  return {
    querySelector: (selector: string) => {
      if (selector === 'input[name="total"]') return { value: String(total) };
      const match = /li\[data-actor-id='([^']+)'\] input/.exec(selector);
      const id = match?.[1];
      return id ? (inputs[id] ?? null) : null;
    },
    inputs,
  };
};

describe("OsePartyXP._calculateShare (BUGFIX-001)", () => {
  const originalActors = game.actors;

  afterEach(() => {
    (game as unknown as { actors: unknown }).actors = originalActors;
  });

  it("excludes 0%-share mules/mounts and dead actors from the XP divisor and awards them 0", () => {
    const actors = [
      makeActor("pc1", 100, 10),
      makeActor("pc2", 100, 8),
      makeActor("ret1", 50, 5),
      makeActor("mule", 0, 7),
      makeActor("dead-pc", 100, 0),
    ];
    (game as unknown as { actors: unknown[] }).actors = actors;

    const el = makeElement(
      1200,
      actors.map((a) => a.id),
    );
    const ctx = { element: el };
    OsePartyXP.prototype._calculateShare.call(ctx);

    // 3 eligible actors (pc1, pc2, ret1) -> baseXpShare = 400
    expect(el.inputs.pc1?.value).toBe(400);
    expect(el.inputs.pc2?.value).toBe(400);
    expect(el.inputs.ret1?.value).toBe(200);
    expect(el.inputs.mule?.value).toBe(0);
    expect(el.inputs["dead-pc"]?.value).toBe(0);
  });

  it("safely outputs 0 when no party members are eligible (no NaN/Infinity)", () => {
    const actors = [makeActor("mule", 0, 7), makeActor("dead", 100, -10)];
    (game as unknown as { actors: unknown[] }).actors = actors;

    const el = makeElement(1000, ["mule", "dead"]);
    OsePartyXP.prototype._calculateShare.call({ element: el });

    expect(el.inputs.mule?.value).toBe(0);
    expect(el.inputs.dead?.value).toBe(0);
  });
});
