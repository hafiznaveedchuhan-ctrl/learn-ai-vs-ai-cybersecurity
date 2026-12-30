import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { canSummarise, covering, overlaps, prefixForHosts, subnetInfo, summarise, toInt } from "../src/ipv4.js";

const cases = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8")) as {
  subnets: { input: string; network: string; broadcast: string; firstHost: string; lastHost: string; usableHosts: number }[];
  summaries: { subnets: string[]; summary: string | null }[];
};

describe("subnetInfo matches the worked answers", () => {
  for (const c of cases.subnets) {
    it(c.input, () => {
      const i = subnetInfo(c.input);
      expect({ network: i.network, broadcast: i.broadcast, firstHost: i.firstHost, lastHost: i.lastHost, usableHosts: i.usableHosts })
        .toEqual({ network: c.network, broadcast: c.broadcast, firstHost: c.firstHost, lastHost: c.lastHost, usableHosts: c.usableHosts });
    });
  }
});

describe("summarise matches the worked answers", () => {
  for (const c of cases.summaries) {
    it(`${c.subnets.join(" + ")} -> ${c.summary}`, () => {
      expect(summarise(c.subnets)).toBe(c.summary);
      expect(canSummarise(c.subnets)).toBe(c.summary !== null);
    });
  }
});

describe("edge cases", () => {
  it("handles /31 and /32", () => {
    expect(subnetInfo("10.66.250.0/31").usableHosts).toBe(2);
    expect(subnetInfo("10.66.0.1/32").firstHost).toBe("10.66.0.1");
  });
  it("rejects bad input", () => {
    for (const bad of ["10.66.0.256/24", "10.66.0/24", "10.66.0.1/33", "10.66.0.1", "10.66.0.1/2a", "abc/24"]) {
      expect(() => subnetInfo(bad)).toThrow();
    }
  });
  it("finds the mask for N hosts", () => {
    expect(prefixForHosts(30)).toBe(27);
    expect(prefixForHosts(31)).toBe(26);
    expect(prefixForHosts(2)).toBe(30);
    expect(prefixForHosts(500)).toBe(23);
  });
  it("detects overlaps", () => {
    expect(overlaps("10.66.17.0/24", "10.66.17.64/27")).toBe(true);
    expect(overlaps("10.66.17.0/27", "10.66.17.32/27")).toBe(false);
  });
  it("finds a covering prefix", () => {
    expect(covering(["10.66.1.0/24", "10.66.40.0/24"])).toBe("10.66.0.0/18");
    expect(toInt("255.255.255.255")).toBe(4294967295);
  });
});
