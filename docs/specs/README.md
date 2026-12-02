# Specs

What the app should learn next, written so that one spec can be picked up and built on its own. Every spec serves [what Abrichten is for](../intent.md); where a spec and that page disagree, the page holds.

Specs 01–08 and 10 each come from a user story filed on the fork (`esany/Abrichten`, issues #1–#8 and #10). The fork's story #9 (plan sets from the model) has no spec yet; it is in the [backlog](backlog.md), where a first version is marked built. Spec 09 and the page on "ready for use" come from the fork's requirement notes, not from a story. Specs 11 and 12 come from the repository's owner, who has settled their open points. Both are built; each says in its "Built" section what is there and what is not, and that no provider has been tried with a real key.
- **"Today" sections** were checked against the code in this repository. File and line references are for that code.
- **Where the check contradicted the original story,** the spec says so.
- **Extra requirement points.** Each spec ends with a section of requirement points that the fork's reviews add. They are not acceptance criteria yet.

| Spec | What it adds | Depends on | Unblocks |
|---|---|---|---|
| [Ready for use](ready-for-use.md) | The fork's 13 criteria for "ready for use" (A01–A13), each with its state in the code | – | a shared yardstick for what the specs are for |
| [01 Headless editing](01-headless-editing.md) | Run the app's own edit commands from a script and save through the app's write path. An implementation candidate exists in the fork but is not published. | – | 06, 07, 09; every script that writes project files |
| [02 Outside changes](02-outside-changes.md) | Notice a change to the open file while the app runs (same candidate) | – | safe use of 01 next to a running app |
| [03 Grain in the structural check](03-grain-in-statics.md) | Stiffness along and across per material; grain requirement in cut list and DXF | – | trustworthy results for plywood and other layered panels |
| [04 Drawer runners](04-drawer-runners.md) | Runners as hardware with real data, box rules, pulled-out collision, order list | – | drawer sizes that match what is bought |
| [05 Drillings from joints](05-drillings-from-joints.md) | Every drilling the plan needs, per part, in list and DXF | – | drilling from the app's output |
| [06 Design decisions](06-design-decisions.md) | Decisions as optional entries linked to parts by ID, beside the project file (built) | 01 | reasons that stay attached to parts |
| [07 Room as reference](07-room-reference.md) | Walls, sockets, pipes and keep-free zones that are shown and checked but never counted | 01 | fitted furniture checked against the real room |
| [08 Machining on parts](08-machining.md) | Grooves, chamfers, rebates and miters in model, cut list and DXF | – | workshop output without side notes |
| [09 Design module](09-design-module.md) | Overview of the optional design module: entries with provenance, typed relations, checks per relation and build state, "not OK yet" in every output, views for people and AI | 01, 06, 07 | A02, A04, A06 of "ready for use" |
| [10 Bracing, joints and loads](10-bracing-joints-loads.md) | Written as the difference to what the structural check does: bracing per connected top plate, a capacity per joint, loads as project settings with a source, the assumptions with every result, hand check cases run against the app | – | a structural check that replaces the hand calculation beside it |
| [11 The assistant and the bundle](11-assistant-and-bundle.md) | An assistant in the app and on the web page with a person's own key (Anthropic, OpenRouter, Google, OpenAI; no server): it researches, explains the checks and proposes changes through the app's own commands, which the person accepts. The project with its entries and attachments as one download. Built, with every provider tried against a stand-in only. | 01, 06, 07, 09 | planning a larger piece without help from outside the app |
| [12 A realistic view](12-realistic-view.md) | A second look of the 3D view: materials with grain and finish, light and shadow, the room as a room, a picture to keep (first stage built; the finer traced still is open) | – | judging the look before building |
| [13 Every project text in German and English](13-two-languages.md) | From the repository's owner: every text a person reads in both languages, both equal; the other language beside each text in the object that holds it, one resolver for the window and the prints, the doors writing translations as not read until a person confirms them. Built in parts; its "Built" section says which | 01, 06, 09, 11 | a plan read by people of either language |

## Suggested order

1. **Read [ready for use](ready-for-use.md) first.** It says which of the fork's criteria each spec serves, and what is missing in the code today.
2. **01, then 02.**
   - **Why.** Today scripts write the JSON directly and skip the store's rules, so a script-written file and the app's own save differ. For example, part numbers appear only once the app has opened the file. 01 closes that gap; 02 keeps a running app from overwriting what a script just wrote.
   - **The fork's candidate.** An implementation candidate exists in the fork but is not published. It covers parts of both, and its open failure case in the window's file switch must be closed first.
   - **Fix the ids alongside.** Duplicate and empty part ids ([E16, E17](../known-defects.md)) undermine everything that points at parts by id.
3. **05 and 08.** They decide whether someone can build from the output alone. Both extend the same outputs (cut list, drilling list, DXF, shop drawings). Fix or mark the workshop-output defects W1–W28 on the way.
4. **07, then 06.** Both add an optional kind of data and need the write path from 01. 06 has an open decision: entries in the project file, or beside it.
5. **09.** Mostly drafts. It needs 06 and 07 as its first parts, and several open decisions to be taken before it can be split into buildable specs.
6. **03 and 04.** Self-contained; pick by need. The load-simulation defects (S1–S33) and the open review points on the contact reports (R01–R08 in [known defects](../known-defects.md#one-report-per-contact-open-review-points)) matter more for trust than either.
7. **10.** After the load-simulation defects, and before anyone relies on the check for a frame of posts and rails.
   - **First what makes a false "ok":** the open rows S40 to S51 in [known defects](../known-defects.md), above all a post with nothing under it (S49), a support read as hung (S41) and layers that do not share load (S43).
   - **Then the check cases:** they tell whether a change moved the app towards the hand calculation or away from it.
   - **Then bracing, joint capacities and the load settings,** each a piece of its own; the load settings touch the file format.
8. **11.** Built. What it leaves open is in its "Built" section: the providers tried with a real key, research through Google and OpenAI, a library across projects.
9. **12.** Its first stage is built; the finer traced still is open.

## Rules that apply to every spec

- **Old files stay valid.** A project without the new data loads, saves and behaves exactly as today.
- **Nothing is dropped silently.**
  - Invalid data is reported on load (`utils/loadChanges.ts`, [decision 0008](../decisions-log/0008-loading-reports-every-change.md)).
  - Unknown fields are kept on every object, written back, and named once on loading ([decision 0017](../decisions-log/0017-unknown-fields-are-kept-and-named.md), [file format](../dev/file-format.md)). A new field must be added to `KNOWN_FIELDS` in `utils/validateProject.ts`, or loading names it as unknown.
  - New data must be typed and validated, and must say what an older build does with it.
- **One rule, one place.** The code keeps each rule in a single function and guards it with a test that scans the sources (see the "guard" tests in `tests/unit/`). New rules follow that pattern.
- **Counting versus showing.** An unticked assembly is out of every list and total (`utils/activeParts.ts`, [decision 0004](../decisions-log/0004-tick-counts-eye-hides.md)); the eye only hides from view. New kinds of data must say which of the two they follow.
- **Unknown is not OK.** A check whose input is missing or open says "unknown", never "ok". A result that is not checked is shown as such, not as a clean result.
- **Design is locked in assembly mode.** Anything that changes the design reads the lock (`store/designLock.ts`).
- **Tests.** Unit tests run with `npm run test:unit`, end-to-end tests with `npm test` after `npm run build`. A spec is done when its acceptance tests exist and both suites pass on macOS and Windows.

## Related

- [`backlog.md`](backlog.md): further ideas from the fork that no spec covers, and a table of the fork's check scripts mapped to specs and backlog items.
- [`known-defects.md`](../known-defects.md), one folder up because it describes the app as it is rather than plans: reported defects and the limits of what the app's results can be trusted for, each checked against the code. It also has a section on what the one-report-per-contact change built and which of its review points are still open.
- [`../decisions-log/`](../decisions-log/README.md): why the app's rules are as they are.
