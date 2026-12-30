import { describe, expect, it } from "vitest";
import { buildPlan, checkPlan } from "../src/plan.js";

describe("Valmora's address plan", () => {
  const plan = buildPlan();
  it("has HQ and 40 branches with eight zones each", () => {
    expect(plan.sites).toHaveLength(41);
    expect(plan.prefixes).toHaveLength(41 * 8);
  });
  it("has no overlapping prefixes and every site summarises to one /24 and one /48", () => {
    expect(checkPlan(plan)).toEqual([]);
  });
  it("puts branch 17's ATMs where the design call says", () => {
    const atm = plan.prefixes.find((p) => p.site === "br17" && p.zone === "atm")!;
    expect(atm.v4).toBe("10.66.17.64/27");
    expect(atm.v6).toBe("fd66:0:17:30::/64");
  });
  it("stays inside the scope's blocks", () => {
    for (const p of plan.prefixes) {
      expect(p.v4.startsWith("10.66.")).toBe(true);
      expect(p.v6.startsWith("fd66:")).toBe(true);
    }
  });
});
