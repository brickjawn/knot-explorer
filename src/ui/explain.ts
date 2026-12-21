// Short explanations behind each "i" in the readout. Written to be
// accurate first and short second; each says what the quantity measures and why
// it matters.

export const EXPLAIN: Record<string, string> = {
  counts:
    "n is the number of strands in this braid, c its crossings, and w the writhe (positive minus negative crossings). These describe this particular picture, not the knot: an isotopy move can change all three while the knot stays the same.",
  mu:
    "μ counts components. A braid closes into one closed curve (a knot) when its strand permutation is a single cycle, and into a link otherwise. Inserting or deleting one crossing changes the permutation, so it can split a knot into a link.",
  alexander:
    "The Alexander polynomial Δ(t) is the oldest polynomial knot invariant (1928). It is computed here from the Burau matrices of the braid. Δ does not change under any isotopy, but different knots can share it: 5₁ and 10₁₃₂ do.",
  jones:
    "The Jones polynomial V(t) (1984) comes from the Kauffman bracket, a sum over smoothings of every crossing. It sees mirror images: V of the mirror is V(1/t), so an asymmetric V proves a knot is chiral. Long braids with many strands are skipped to keep the page fast.",
  signature:
    "The signature σ is a signed count from the Seifert form of a surface the knot bounds. It flips sign under mirroring, so σ ≠ 0 proves chirality, and |σ|/2 is a lower bound for both the unknotting number and the 4-ball genus.",
  det:
    "The determinant is |Δ(−1)|. It is always odd for a knot, and a knot can be Fox p-coloured (each arc gets a number mod p, with a rule at every crossing) exactly when the prime p divides it. The trefoil has determinant 3, which is why it is 3-colourable.",
  genus:
    "The 3-genus g is the fewest handles an orientable surface bounded by the knot needs. Seifert's algorithm on this braid gives the diagram genus bound g ≤ (c − n + 2 − μ)/2; the exact genus is only shown when table provenance is intact.",
  pcolor:
    "A Fox p-coloring assigns colors mod p to diagram arcs so that 2·over ≡ under₁ + under₂ (mod p) at every crossing. Non-trivial colorings exist for an odd prime p if and only if p divides det(K). Only dividing primes are listed.",
  chirality:
    "A knot is chiral if no motion turns it into its mirror image. σ ≠ 0 or an asymmetric Jones polynomial proves it. Amphicheiral is only shown when the table says so, or for K # mirror(K), which is amphicheiral by construction. Symmetric invariants alone never prove amphicheirality, so those knots read Unresolved.",
  id:
    "Identification compares Jones, Conway and σ with every knot up to 12 crossings, in both mirror images. A match is evidence, not proof: a knot with more crossings can share the same invariants, and some table knots share them with each other.",
  lk:
    "The linking number counts how many times two components wind around each other: half the signed crossings between them. Mirroring flips its sign.",
  split:
    "A braid that never uses some generator σᵢ falls into two separate pieces, so its closure is a split link and its Alexander polynomial is 0. A braid that uses every generator can still be split, so the app only labels the first case.",
  moves:
    "Green moves are isotopies (braid relations, conjugation, stabilization). They change the picture and leave every invariant alone. Orange edits (flip, insert, delete) change the knot.",
  cable:
    "A (2,q) cable runs two parallel copies of the knot, twisted q half-turns relative to the Seifert framing. Its Alexander polynomial is Δ_K(t²)·Δ_T(2,q)(t), and its signature equals that of the torus knot T(2,q).",
  sum:
    "The connected sum cuts both knots open and joins the ends. The trefoil with itself is the granny knot (σ = −4). The trefoil with its mirror is the square knot: σ = 0 and amphicheiral by construction.",
  seifert:
    "Seifert's algorithm turns any knot diagram into an orientable surface with the knot as its boundary: one disk per strand of the braid, one half-twisted band per crossing. The two sides are tinted differently so you can see there is a consistent top and bottom.",
};
