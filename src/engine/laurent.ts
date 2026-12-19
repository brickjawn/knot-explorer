// Laurent polynomials with exact BigInt coefficients.
//
// Keys are integer exponents. Callers decide what one unit of exponent means:
// the Kauffman bracket uses powers of A, and the knot polynomials (Jones,
// Alexander) use "doubled" exponents so that half-integer powers of t are
// stored exactly (key k means t^(k/2)).

export class Laurent {
  readonly terms: Map<number, bigint>;

  constructor(terms?: Map<number, bigint> | Iterable<[number, bigint]>) {
    this.terms = new Map();
    if (terms) {
      for (const [k, v] of terms) {
        if (v !== 0n) this.terms.set(k, (this.terms.get(k) ?? 0n) + v);
      }
      for (const [k, v] of this.terms) if (v === 0n) this.terms.delete(k);
    }
  }

  static zero(): Laurent {
    return new Laurent();
  }

  static one(): Laurent {
    return Laurent.mono(0, 1n);
  }

  static mono(exp: number, coef: bigint): Laurent {
    return new Laurent(coef === 0n ? [] : [[exp, coef]]);
  }

  /** Build from a dense coefficient list starting at exponent `start`. */
  static fromArray(start: number, coefs: Array<number | bigint>): Laurent {
    return new Laurent(coefs.map((c, i) => [start + i, BigInt(c)] as [number, bigint]));
  }

  isZero(): boolean {
    return this.terms.size === 0;
  }

  minExp(): number {
    let m = Infinity;
    for (const k of this.terms.keys()) if (k < m) m = k;
    return m;
  }

  maxExp(): number {
    let m = -Infinity;
    for (const k of this.terms.keys()) if (k > m) m = k;
    return m;
  }

  coef(exp: number): bigint {
    return this.terms.get(exp) ?? 0n;
  }

  add(o: Laurent): Laurent {
    const r = new Map(this.terms);
    for (const [k, v] of o.terms) {
      const s = (r.get(k) ?? 0n) + v;
      if (s === 0n) r.delete(k);
      else r.set(k, s);
    }
    return new Laurent(r);
  }

  sub(o: Laurent): Laurent {
    return this.add(o.scale(-1n));
  }

  scale(c: bigint): Laurent {
    if (c === 0n) return Laurent.zero();
    const r = new Map<number, bigint>();
    for (const [k, v] of this.terms) r.set(k, v * c);
    return new Laurent(r);
  }

  shift(by: number): Laurent {
    const r = new Map<number, bigint>();
    for (const [k, v] of this.terms) r.set(k + by, v);
    return new Laurent(r);
  }

  mul(o: Laurent): Laurent {
    const r = new Map<number, bigint>();
    for (const [a, x] of this.terms) {
      for (const [b, y] of o.terms) {
        const k = a + b;
        r.set(k, (r.get(k) ?? 0n) + x * y);
      }
    }
    return new Laurent(r);
  }

  /** Substitute exponent e -> f(e). Used for t -> 1/t and unit conversions. */
  mapExp(f: (e: number) => number): Laurent {
    const r = new Map<number, bigint>();
    for (const [k, v] of this.terms) {
      const nk = f(k);
      r.set(nk, (r.get(nk) ?? 0n) + v);
    }
    return new Laurent(r);
  }

  /** Exact division. Throws if the divisor does not divide this polynomial. */
  divExact(d: Laurent): Laurent {
    if (d.isZero()) throw new Error("division by zero polynomial");
    if (this.isZero()) return Laurent.zero();
    const dTop = d.maxExp();
    const dLead = d.coef(dTop);
    let rem: Laurent = this;
    const q = new Map<number, bigint>();
    const dMin = d.minExp();
    const stop = this.minExp() - dMin; // lowest possible quotient exponent
    while (!rem.isZero()) {
      const top = rem.maxExp();
      const e = top - dTop;
      if (e < stop) throw new Error("inexact polynomial division");
      const c = rem.coef(top);
      if (c % dLead !== 0n) throw new Error("inexact polynomial division (coefficient)");
      const qc = c / dLead;
      q.set(e, (q.get(e) ?? 0n) + qc);
      rem = rem.sub(d.shift(e).scale(qc));
    }
    return new Laurent(q);
  }

  equals(o: Laurent): boolean {
    if (this.terms.size !== o.terms.size) return false;
    for (const [k, v] of this.terms) if (o.terms.get(k) !== v) return false;
    return true;
  }

  /** Sum of coefficients (value at 1). */
  valueAtOne(): bigint {
    let s = 0n;
    for (const v of this.terms.values()) s += v;
    return s;
  }

  /** Sorted [exponent, coefficient] pairs. */
  entries(): Array<[number, bigint]> {
    return [...this.terms.entries()].sort((a, b) => a[0] - b[0]);
  }

  /** Canonical string key, used for table lookup. */
  key(): string {
    return this.entries().map(([k, v]) => `${k}:${v}`).join(",");
  }

  /**
   * Human-readable form. `unit` is how many key steps make one power of the
   * variable: 1 for plain exponents, 2 for doubled (half-integer) exponents.
   */
  format(variable = "t", unit = 1): string {
    if (this.isZero()) return "0";
    const parts: string[] = [];
    const ent = this.entries().reverse();
    ent.forEach(([k, v], idx) => {
      const neg = v < 0n;
      const a = neg ? -v : v;
      const e = k / unit;
      const eStr = Number.isInteger(e) ? String(e) : `${k}/${unit}`;
      let mono: string;
      if (k === 0) mono = String(a);
      else {
        const base = e === 1 ? variable : `${variable}^${e < 0 || !Number.isInteger(e) ? `(${eStr})` : eStr}`;
        mono = a === 1n ? base : `${a}*${base}`;
      }
      if (idx === 0) parts.push(neg ? `-${mono}` : mono);
      else parts.push(neg ? `- ${mono}` : `+ ${mono}`);
    });
    return parts.join(" ");
  }
}

/** Parse KnotInfo-style polynomials such as "t^(-2) - t^(-1) + 1 - 2*t + t^2" or "1+ z^2". */
export function parseKnotInfoPoly(src: string, variable: string): Laurent {
  const s = src.replace(/\s+/g, "");
  if (s === "" || s === "0") return Laurent.zero();
  const terms: Array<[number, bigint]> = [];
  const re = new RegExp(
    `([+-]?)(\\d*)\\*?(${variable})?(?:\\^\\(?(-?\\d+)(?:/(\\d+))?\\)?)?`,
    "g",
  );
  let m: RegExpExecArray | null;
  let consumed = 0;
  while ((m = re.exec(s)) !== null) {
    if (m[0] === "") {
      re.lastIndex++;
      continue;
    }
    const [, sign, digits, v, expNum, expDen] = m;
    if (!digits && !v) throw new Error(`cannot parse term in "${src}"`);
    let c = digits ? BigInt(digits) : 1n;
    if (sign === "-") c = -c;
    let exp2 = 0; // doubled exponent
    if (v) {
      const num = expNum !== undefined ? Number(expNum) : 1;
      const den = expDen !== undefined ? Number(expDen) : 1;
      if (den !== 1 && den !== 2) throw new Error(`unsupported exponent in "${src}"`);
      exp2 = den === 2 ? num : num * 2;
    }
    terms.push([exp2, c]);
    consumed += m[0].length;
  }
  if (consumed !== s.length) throw new Error(`unparsed text in "${src}"`);
  return new Laurent(terms);
}
