// Connected sum and (2,q) cabling as braid-word constructions.

import { Braid, MAX_STRANDS, components, makeBraid, mirror, writhe } from "./braid";

export class ConstructionError extends Error {}

/**
 * K1 # K2: beta1 in B_n1, beta2 in B_n2 -> beta1 * shift(beta2, n1 - 1) in B_(n1+n2-1).
 * Both braids must close to knots. If `mirrorSecond`, beta2 is mirrored first.
 */
export function connectedSum(b1: Braid, b2: Braid, mirrorSecond = false): Braid {
  if (components(b1) !== 1 || components(b2) !== 1) throw new ConstructionError("connected sum needs two knots");
  const second = mirrorSecond ? mirror(b2) : b2;
  const n = b1.n + second.n - 1;
  if (n > MAX_STRANDS) throw new ConstructionError("connected sum would exceed the strand limit");
  const shift = b1.n - 1;
  const word = [...Array.from(b1.word), ...Array.from(second.word, (g) => Math.sign(g) * (Math.abs(g) + shift))];
  return makeBraid(n, word);
}

/** True when b2's word is exactly the mirror of b1's word (used for the K # mirror K badge). */
export function isExactMirrorPair(b1: Braid, b2: Braid): boolean {
  if (b1.n !== b2.n || b1.word.length !== b2.word.length) return false;
  for (let i = 0; i < b1.word.length; i++) if (b1.word[i] !== -b2.word[i]) return false;
  return true;
}

/**
 * (2,q) cable with Seifert (0-) framing. Each strand is doubled with the
 * blackboard framing of the braid closure (which equals the writhe w), then
 * q - 2w half-twists are appended on the first doubled pair.
 */
export function cable2(b: Braid, q: number): Braid {
  if (components(b) !== 1) throw new ConstructionError("cabling needs a knot");
  if (!Number.isInteger(q) || q % 2 === 0) throw new ConstructionError("q must be odd");
  const n = 2 * b.n;
  if (n > MAX_STRANDS) throw new ConstructionError("cable would exceed the strand limit");
  const word: number[] = [];
  for (const g of b.word) {
    const i = Math.abs(g);
    if (g > 0) word.push(2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
    else word.push(-2 * i, -(2 * i + 1), -(2 * i - 1), -2 * i);
  }
  const k = q - 2 * writhe(b);
  for (let j = 0; j < Math.abs(k); j++) word.push(Math.sign(k));
  return makeBraid(n, word);
}
