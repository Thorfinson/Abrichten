# 0004. The tick decides what counts; the eye only hides

- **Status:** Accepted
- **Code:** `utils/activeParts.ts` (`assemblyCounts`)
- **Guard:** `tests/unit/parts-view.test.mjs`

## Context

The eye on an assembly did two things at once. It hid the assembly from view, and it took it out of every list and total, so that one project could hold design variants. Hiding a part to look behind it therefore changed the cutting list. The rule was also written out again in 18 files: the 3D view, handles, snapping, marquee, joints, grooves, collisions, statics, the parts column and file loading.

## Decision

- **Tick** (assemblies only): ticked counts everywhere, unticked counts nowhere. An unticked assembly is out of the view and out of every list and total: cutting list, fastener summary, cost, nesting, boring list, shop drawings, statics, assembly steps.
- **Eye** (every level: assembly, subgroup, part role, material, single part): hides from view only. Hidden parts still count in every list.
- **X-ray**: picks parts out to show where they sit. Like the eye it is a view, and it is not saved in the file.
- Whether an assembly counts is read in one place, `assemblyCounts`.

## Consequences

- Design variants are kept as unticked assemblies.
- Hidden parts leave the selection and ⌘A, and are no snap targets.
- A new place that needs to know whether a part counts must ask `assemblyCounts`. The guard test fails for a new copy of the rule.
