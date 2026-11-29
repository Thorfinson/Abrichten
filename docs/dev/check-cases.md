# Hand check cases

A hand calculation is a check case that tests the app; where the two differ, that is a finding against the app ([intent](../intent.md#how-far-the-structural-check-goes)). This page is the format of such a case and the command that runs a file of them against a project ([spec 10](../specs/10-bracing-joints-loads.md), [decision 0196](../decisions-log/0196-a-hand-check-case-is-checked-in-itself-and-against-the-app.md)).

```
node scripts/check-cases.mjs [--json] CASES PROJECT
```

- `CASES`: a JSON file of cases, as below. `PROJECT`: a project file (`*.abrichten.json`). Both are read, nothing is written.
- **Output:** a table, or with `--json` one JSON object with the same content and the project file's sha256.
- **Exit code:** 0 when no comparable value deviates and no case contradicts itself; 1 otherwise; 2 on wrong use or a file that does not read.
- A case that agrees is no proof. The structural check stays a planning aid.

## What is done with a case

Two things, reported apart:

1. **The case in itself.** The formula is recomputed from the inputs and compared with the expected values within their tolerances: *consistent*, *inconsistent*, or *not checked* with the reason (no formula, a formula that is no arithmetic, an expected value the formula does not compute, no tolerance).
2. **The case against the app.** The app's structural check runs on the project, by the app's own code, with the loads the case states. For each part the case names, the app's value is compared with the expected value: *agrees* or *deviates*. Where the app has no comparable quantity, the part is not in the project (or its assembly is not ticked), the case's loads cannot be set, or no tolerance is stated: *not comparable*, with the reason, never "ok".

## The file

```json
{
  "schema": "abrichten-check-cases/1",
  "cases": [
    {
      "id": "R-01",
      "source": "beam formulas; who calculated it and where it is written down",
      "parts": ["fach"],
      "loadCase": "20 kg spread over the shelf and its own weight; the deflection without creep",
      "formula": "I=b*h^3/12; W=b*h^2/6; M=F*L/8; sigma=M/W; w=5*F*L^3/(384*E*I); R=F/2",
      "inputs": { "L": 564, "b": 300, "h": 19, "E": 2200, "F": 219.85 },
      "expected": { "w": 1.361, "sigma": 0.859, "R": 109.93 },
      "tolerance": { "w": { "formula": 0.001, "app": "5%" }, "sigma": "5%", "R": 1 },
      "limit": "span/300 = 1.88 mm for the final deflection",
      "app": {
        "payloadKg": 0,
        "loads": [{ "part": "fach", "payloadKg": 20 }],
        "compare": {
          "w": { "quantity": "deflectionInstant" },
          "sigma": { "quantity": "stress" },
          "R": { "quantity": "reaction", "to": "links" }
        }
      }
    }
  ]
}
```

| Field | Means |
|---|---|
| `id` | the case's name in the output |
| `source` | where the calculation comes from. Kept, not read |
| `parts` | the ids of the parts it concerns. Each is compared on its own |
| `loadCase` | the load case in words |
| `formula` | a chain of arithmetic assignments, separated by `;` or line breaks: `name = expression` of numbers, names, `+ - * / ^` and brackets. A name is an input or something assigned before. Nothing else is read: no functions, no code (a root is `^0.5`; a constant such as π is an input) |
| `inputs` | the numbers the formula starts from, by name |
| `expected` | the hand values, by the name the formula gives them |
| `tolerance` | per expected value: a number (absolute, in the value's unit), `"5%"` (of the expected value), or `{ "formula": …, "app": … }` where the two comparisons need different ones: a hand value rounded to two decimals against its own formula, a beam formula against the app's plate. Without a tolerance a value is not judged |
| `limit` | what the result is judged against, in words. Kept and printed, not read |
| `app` | how the case maps to the app, below. Without it the case is checked in itself only |

### `app`: how a case maps to the app

| Field | Means |
|---|---|
| `comparable`, `reason` | `"comparable": false` with a `reason`: the case says itself that the app has nothing to compare with (a joint's capacity, say). Reported as not comparable with that reason |
| `payloadKg` | the payload per shelf of the run, as typed in the window's legend. 0 when missing: a case states its loads |
| `loads` | loads put on parts for this run only: `{ "part": id, "payloadKg": n }` sets the part's own Payload field; `{ "part": id, "placedKg": n, "x": …, "z": …, "w": …, "d": … }` places a load (mm from the part's left and back edge). The app's own rules apply: a placed load counts only on a lying part whose height is its thickness. A load the app does not take makes the case not comparable |
| `compare` | per expected value, the app quantity it is compared with: `{ "quantity": name }` and what that quantity needs |

### The app's quantities

The expected value must be in the quantity's unit; a formula can end in a line that converts (`M_Nm=M/1000`).

| `quantity` | Unit | What the app gives |
|---|---|---|
| `load` | N | everything the part carries, its own weight included. Compare it first: a result means little where the loads differ |
| `ownWeight` | N | the part's own weight |
| `span` | mm | the free span the deflection is measured against. Not comparable where the app reads the part as a cantilever, or finds no span |
| `deflection` | mm | the final deflection, creep included: what the window shows |
| `deflectionInstant` | mm | the deflection without creep: the app's final deflection divided by its creep factor 1 + k_def, which the row names. For a hand value computed with the short-term stiffness |
| `utilisation` | – | the highest utilisation: stress over the strength under permanent load; 1 means it breaks |
| `stress` | N/mm² | utilisation × the strength under permanent load (f_m,k × k_mod). Only for a material that is the same in every direction and where stress governs: for solid wood and other materials that differ along and across the grain the app rates an interaction of stresses, and the number is given for information, not compared |
| `reaction` | N | what the part hands to one support: `"to"` a part id, `"floor"` or `"wall"`; without `to`, to its most loaded support |
| `tippingFactor` | – | the safety factor against tipping of the piece the part belongs to, `"direction"`: `front`, `back`, `left` or `right`, with the app's outside load |

The app has no quantity for the capacity of a joint or a fastener, for bracing, or for the pressure in a contact; a case about one of them says `"comparable": false`.

## In the code

- `scripts/check-cases.mjs`: `evaluateFormula` (the parser), `checkSelf`, `checkAgainstApp`, `checkCases`, the quantities in `QUANTITIES`.
- **`appValuesPerPart(project, { payloadKg, loads })`** is the one function that asks the app: it runs the structural check on a project through `scripts/lib/app.mjs` (`utils/activeParts.ts` `staticInputs`, `services/static-sim.ts` `simulateStatics`) and returns the values per part. Everything else in the script only compares.
- Tests: `tests/unit/check-cases.test.mjs`, with an invented shelf unit and four cases: one that agrees, one that deviates on purpose, one that is not comparable, one that contradicts itself.
