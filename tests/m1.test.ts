// M1 engine tests. Random tests use fixed seeds.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  Braid, Laurent, MoveResult, NO_PROVENANCE, Provenance, buildTable, cable2, commute, braidRelation,
  cancelPair, computeAll, conjugate, connectedSum, destabilize, flip, insertPair, isExactMirrorPair,
  jonesGate, makeBraid, mirrorMove, movesAt, nextProvenance, parseBraid, stabilize, KnotTable,
} from "../src/engine/index";
import { alexander } from "../src/engine/burau";
import { jones } from "../src/engine/jones";
import { braidSignature } from "../src/engine/seifert";
import { CURATED, presetFromTable, torusBraid } from "../src/engine/presets";
import { InvariantsClient, Outcome, WorkerLike } from "../src/worker/client";
import { FromWorker, ToWorker, readoutToWire } from "../src/worker/protocol";

const table: KnotTable = buildTable(JSON.parse(readFileSync(resolve(__dirname, "../src/data/table.json"), "utf8")));
const preset = (name: string) => presetFromTable(table.byName.get(name)!);
const full = (b: Braid, p: Provenance = NO_PROVENANCE) => computeAll(b, p, { table });

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe("chirality badge and provenance", () => {
  it("4_1: unresolved from computation alone, amphicheiral as a preset", () => {
    const p = preset("4_1");
    expect(full(p.braid).badge.state).toBe("unresolved");
    expect(full(p.braid, p.provenance).badge.label).toBe("Amphicheiral (table)");
  });

  it("9_42: chiral by signature", () => {
    expect(full(preset("9_42").braid).badge.label).toBe("Chiral (σ ≠ 0)");
  });

  it("10_48 typed: unresolved, ID says polarity unresolved", () => {
    const r = full(preset("10_48").braid);
    expect(r.badge.label).toBe("Unresolved");
    expect(r.id?.summary).toBe("Invariants match 10_48 or its mirror (polarity unresolved)");
  });

  it("10_48 preset: chiral (table)", () => {
    const p = preset("10_48");
    expect(full(p.braid, p.provenance).badge.label).toBe("Chiral (table)");
  });

  it("8_17 preset: amphicheiral (table)", () => {
    const p = preset("8_17");
    expect(full(p.braid, p.provenance).badge.label).toBe("Amphicheiral (table)");
  });

  it("mirror keeps the badge and flips polarity; edits clear provenance", () => {
    const p = preset("5_2");
    const m = mirrorMove(p.braid);
    const pm = nextProvenance(p.provenance, { kind: m.kind });
    expect(pm.kind === "table" && pm.mirrored).toBe(true);
    const r = full(m.braid, pm);
    expect(r.badge.state).toBe("chiral");
    expect(r.id?.summary).toBe("Invariants match mirror of 5_2");
    const f = flip(p.braid, 0)!;
    expect(nextProvenance(p.provenance, { kind: f.kind })).toEqual(NO_PROVENANCE);
  });

  it("no table knot has computed chirality that contradicts its table symmetry", () => {
    for (const k of table.knots) {
      const p = presetFromTable(k);
      expect(() => full(p.braid, p.provenance)).not.toThrow();
    }
  });
});

describe("identification", () => {
  it("every table knot finds itself", () => {
    for (const k of table.knots) {
      const r = full(presetFromTable(k).braid);
      expect(r.id?.candidates.map((c) => c.name)).toContain(k.name);
    }
  });

  it("11n34 and 11n42 come back as a candidate list", () => {
    const r = full(preset("11n_34").braid);
    const names = r.id!.candidates.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["11n_34", "11n_42"]));
    expect(r.id!.summary).toContain("can't separate them");
  });

  it("5_1 and 10_132 are told apart by signature", () => {
    const a = full(preset("5_1").braid);
    expect(a.id!.candidates.map((c) => c.name)).toEqual(["5_1"]);
    const b = full(preset("10_132").braid);
    expect(b.id!.candidates.map((c) => c.name)).toEqual(["10_132"]);
  });

  it("the unknot is matched with the not-a-proof caveat", () => {
    expect(full(makeBraid(1, [])).id!.summary).toBe("Invariants match the unknot (not a proof)");
  });

  it("links are not identified", () => {
    expect(full(parseBraid("[1,1]")).id!.status).toBe("not-a-knot");
  });
});

describe("constructions", () => {
  const T = (q: number) => makeBraid(2, Array(Math.abs(q)).fill(Math.sign(q)));

  it("square knot built as K # mirror K is amphicheiral by construction", () => {
    const k = preset("3_1").braid;
    const sq = connectedSum(k, k, true);
    expect(isExactMirrorPair(k, mirrorMove(k).braid)).toBe(true);
    const prov = nextProvenance(NO_PROVENANCE, { kind: "connected-sum", amphicheiralByConstruction: true });
    const r = full(sq, prov);
    expect(r.signature).toEqual({ status: "ok", value: 0 });
    expect(r.badge.label).toBe("Amphicheiral (K # mirror K)");
    const flipped = flip(sq, 0)!;
    const p2 = nextProvenance(prov, { kind: flipped.kind });
    expect(full(flipped.braid, p2).badge.reason).not.toBe("construction");
  });

  it("granny knot 3_1 # 3_1 has signature -4 and is chiral", () => {
    const k = preset("3_1").braid;
    const r = full(connectedSum(k, k));
    expect(r.signature).toEqual({ status: "ok", value: -4 });
    expect(r.badge.label).toBe("Chiral (σ ≠ 0)");
  });

  it("(2,q) cable of the unknot is T(2,q)", () => {
    for (const q of [-7, -3, -1, 1, 3, 5, 9]) {
      const c = cable2(makeBraid(1, []), q);
      expect(jones(c).poly.equals(jones(T(q)).poly)).toBe(true);
    }
  });

  const companions = ["3_1", "4_1", "5_2", "6_1", "8_19", "10_48"];
  for (const name of companions) {
    it(`Seifert formula and Litherland hold for (2,q) cables of ${name}`, () => {
      const K = preset(name).braid;
      for (const q of [-5, -1, 1, 3, 7]) {
        const c = cable2(K, q);
        // Delta_cable(t) = Delta_K(t^2) * Delta_T(2,q)(t), doubled exponents
        const expected = alexander(K).mapExp((k) => 2 * k).mul(alexander(T(q)));
        expect(alexander(c).equals(expected)).toBe(true);
        expect(braidSignature(c)).toBe(braidSignature(T(q)));
      }
    });
  }

  it("10_71 2-cable skips Jones on strands, keeps Alexander and signature", () => {
    const c = cable2(preset("10_71").braid, 1);
    expect(c.n).toBe(10);
    const r = full(c);
    expect(r.jones).toEqual({ status: "skipped", reason: "strands" });
    expect(r.signature.status).toBe("ok");
    expect(r.alexander.isZero()).toBe(false);
  });

  it("torus braid T(3,6) is a 3-component link, T(2,-3) is the left trefoil", () => {
    expect(full(torusBraid(3, 6)).mu).toBe(3);
    expect(full(torusBraid(2, -3)).signature).toEqual({ status: "ok", value: 2 });
  });
});

describe("moves", () => {
  const r = rng(424242);
  function randomIsotopy(b: Braid): MoveResult | null {
    const L = b.word.length;
    const p = L ? Math.floor(r() * L) : 0;
    switch (Math.floor(r() * 7)) {
      case 0: return commute(b, p);
      case 1: return braidRelation(b, p);
      case 2: return cancelPair(b, p);
      case 3: return insertPair(b, Math.floor(r() * (L + 1)), 1 + Math.floor(r() * Math.max(1, b.n - 1)), r() < 0.5 ? 1 : -1);
      case 4: return conjugate(b, r() < 0.5 ? 1 : -1);
      case 5: return stabilize(b, r() < 0.5 ? 1 : -1);
      default: return destabilize(b);
    }
  }

  it("500 random braids x 20 random isotopy moves leave every invariant unchanged", () => {
    for (let t = 0; t < 500; t++) {
      const n = 2 + Math.floor(r() * 3);
      const len = Math.floor(r() * 10);
      const w: number[] = [];
      for (let k = 0; k < len; k++) w.push((1 + Math.floor(r() * (n - 1))) * (r() < 0.5 ? 1 : -1));
      let b = makeBraid(n, w);
      const v0 = jones(b).poly;
      const a0 = alexander(b);
      const s0 = braidSignature(b);
      for (let m = 0; m < 20; m++) {
        const res = randomIsotopy(b);
        if (!res || res.braid.n > 6) continue;
        expect(res.kind).toBe("isotopy");
        b = res.braid;
      }
      expect(jones(b).poly.equals(v0)).toBe(true);
      expect(alexander(b).equals(a0)).toBe(true);
      expect(braidSignature(b)).toBe(s0);
    }
  });

  it("destabilize undoes stabilize", () => {
    const b = parseBraid("[1,-2,1,-2]");
    const s = stabilize(b, 1)!;
    const d = destabilize(s.braid)!;
    expect(d.braid.n).toBe(3);
    expect(jones(d.braid).poly.equals(jones(b).poly)).toBe(true);
  });

  it("movesAt only offers moves that apply, isotopies before edits", () => {
    const opts = movesAt(parseBraid("[1,2,1,-3]"), 0);
    const names = opts.map((o) => o.name);
    expect(names).toContain("braid-relation");
    expect(names).not.toContain("cancel-pair");
    const firstEdit = opts.findIndex((o) => o.kind === "edit");
    expect(opts.slice(0, firstEdit).every((o) => o.kind === "isotopy")).toBe(true);
  });
});

describe("budget", () => {
  it("every table knot passes the Jones gate", () => {
    for (const k of table.knots) expect(jonesGate(makeBraid(k.n, k.braid)).run).toBe(true);
  });

  it("the decision is deterministic: same braid, same answer, no clock involved", () => {
    const b = cable2(preset("7_4").braid, 3);
    const spy = vi.spyOn(performance, "now");
    const a = jonesGate(b);
    for (let i = 0; i < 10; i++) expect(jonesGate(b)).toEqual(a);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("worker client", () => {
  class FakeWorker implements WorkerLike {
    onmessage: ((ev: { data: FromWorker }) => void) | null = null;
    sent: ToWorker[] = [];
    terminated = false;
    postMessage(m: ToWorker) {
      this.sent.push(m);
    }
    terminate() {
      this.terminated = true;
    }
    reply(m: FromWorker) {
      this.onmessage?.({ data: m });
    }
  }

  function setup() {
    const workers: FakeWorker[] = [];
    vi.useFakeTimers();
    const client = new InvariantsClient(() => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    }, 4000, { set: (f, ms) => setTimeout(f, ms), clear: (t) => clearTimeout(t) });
    const seen: Array<[number, Outcome["kind"]]> = [];
    client.onOutcome((id, o) => seen.push([id, o.kind]));
    return { client, workers, seen };
  }

  const wire = (b: Braid) => readoutToWire(computeAll(b, NO_PROVENANCE, { table }));

  it("a new submit cancels the job in flight and ignores its late replies", () => {
    const { client, workers, seen } = setup();
    const b = parseBraid("[1,1,1]");
    const j1 = client.submit(b, NO_PROVENANCE);
    const j2 = client.submit(b, NO_PROVENANCE);
    expect(workers[0].terminated).toBe(true);
    workers[0].reply({ type: "result", jobId: j1, phase: "full", readout: wire(b) });
    workers[1].reply({ type: "result", jobId: j2, phase: "full", readout: wire(b) });
    expect(seen).toEqual([[j1, "cancelled"], [j2, "result"]]);
    vi.useRealTimers();
  });

  it("the timeout backstop terminates a stuck worker", () => {
    const { client, workers, seen } = setup();
    const j = client.submit(parseBraid("[1,1,1]"), NO_PROVENANCE);
    vi.advanceTimersByTime(4001);
    expect(workers[0].terminated).toBe(true);
    expect(seen).toEqual([[j, "timeout"]]);
    vi.useRealTimers();
  });

  it("the table is resent to a replacement worker", () => {
    const { client, workers } = setup();
    client.setTable({ knots: [] });
    client.submit(parseBraid("[1]"), NO_PROVENANCE);
    client.submit(parseBraid("[1]"), NO_PROVENANCE);
    expect(workers[1].sent[0]).toEqual({ type: "table", table: { knots: [] } });
    vi.useRealTimers();
  });

  it("readouts survive the wire round trip", () => {
    const b = parseBraid("[1,1]");
    const r = computeAll(b, NO_PROVENANCE, { table });
    const w = readoutToWire(r);
    const back = JSON.parse(JSON.stringify(w));
    expect(back.alexander).toEqual(w.alexander);
    expect(new Laurent(back.alexander.map(([k, v]: [number, string]) => [k, BigInt(v)])).equals(r.alexander)).toBe(true);
  });
});

describe("curated presets", () => {
  it("all curated names exist in the table", () => {
    for (const n of CURATED) expect(table.byName.has(n)).toBe(true);
  });
});
