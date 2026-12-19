# Convention exceptions

The build-time check (`scripts/build_table.ts`) compares the engine with KnotInfo exactly. Any entry that differs must be listed here with a reason, or the build fails. Nothing is flipped silently.

| ID | Knot | Field | KnotInfo | Engine | Reason |
|---|---|---|---|---|---|
| E-1 | 0_1 | determinant | 0 | 1 | KnotInfo lists 0 for the unknot. The determinant is \|Δ(-1)\| = 1. |
