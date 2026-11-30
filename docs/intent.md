# What Abrichten is for

Abrichten is a local desktop app with which one person plans a piece of furniture and then builds it from what the app prints: a shelf, a cabinet, a fitted kitchen in wood and stone. It is made for people who build what they plan, including someone who builds for the first time and has the material only once.

**The measure.** A plan is ready when someone can cut, drill and assemble from the app's documents alone, and every number in them is either checked or marked as not checked. The first project that has to pass this from the first board to the last screw is a free-standing kitchen on a timber frame with a stone top. It is also the example the app is shown with, together with the decisions behind it.

Where this page and a spec disagree, this page holds and the spec is corrected.

## One model, four questions

Everything is in one project file: parts, joints, fasteners, hardware, and the room the piece stands in. Every list, drawing and check is computed from it. Nothing is typed twice, and each rule is kept in one place in the code.

The app answers four questions about that model:

1. **Does it fit?** Sizes, collisions, the room's walls, sockets and pipes, and whether each part can still be put in.
2. **Does it hold?** The structural check.
3. **Can I build it?** Cut list, sheet layout, drillings, drawings, plan set, order list, and assembly steps that are checked as built.
4. **Why is it so?** The decisions and requirements behind the parts.

## How far the structural check goes

- **The app is the one place where structure is computed.** There is no second calculator beside it. A hand calculation is a check case that tests the app; where the two differ, that is a finding against the app.
- **It covers what the builder has to decide:** bending and deflection of each part, supports and load paths, joints and fasteners, bracing, tipping. Loads are inputs with a source, never constants in the code.
- **It is a planning aid, not a certificate.** Every result shows its assumptions and says what is not checked. Where a failure could hurt someone or destroy the piece, the app says so and names what is still owed: a check by a competent person, or a load test. It does not replace either.

## Where the reasons live

- **In an optional entries file beside the project file:** decisions, requirements, questions, findings and measurements, each with its source, its status and its history. An entry points at parts by id and never copies their values.
- **The app is complete without it.** With it, the app shows what a change touches and what is not OK yet.
- **A fact has one place.** There is one format and one way to write it. Notes and side tools do not keep a second copy.

## Who uses it

- **A person at the window** designs, looks and decides. The app is their visual check.
- **Scripts and AI assistants come through the same door.** What they change runs the app's own commands, rules and guarded save. What they read carries the same marks as the window: draft, unsure, not checked. They prepare and check; the person decides and releases.
- **The checks are rules and work without AI.** The built-in assistant helps to start a design from a sketch or a description; it also researches what a plan needs, reads and explains what the checks found, and proposes changes and entries, which the person accepts or discards. It is never the source of a result.

## Rules that hold everywhere

- **Never a false OK.** Unknown is not OK. An output is a draft until the designer releases it, and a release ends when the parts change.
- **Checks inform, they never block designing.**
- **Old files stay valid.** Nothing is dropped silently; loading says what it changed.
- **The design decides, assembly reads.**
- **Every assembly step ends in a state that stands on its own,** or names the temporary support it needs.
- **Show what the situation needs,** and let the rest be found when it is wanted.

## What it is not

- **Not general CAD.** It models boards, bars, sheets and slabs, not free forms.
- **Not certified structural engineering.**
- **Not a tool for running a project:** no tasks, approvals or coordination of helpers.
- **Not a service.** It runs on your machine, on files on your disk. The web page shows it with the example project and keeps nothing.
- **Not a place for private projects.** The example project is published on purpose, with the decisions about the piece itself and nothing about the app or the way of working. No other real project's files belong in this repository.

## When two goals pull apart

1. A wrong OK is worse than a missing feature.
2. Being able to build from the output comes before comfort in modelling.
3. One place for a fact comes before convenience.
