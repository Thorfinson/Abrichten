# 0336. The suggested order keeps a kind of work together and does not depend on what the statics can rate

- **Status:** Accepted, 2026-11-30. Supersedes in part [0140](0140-the-suggested-order-follows-what-carries-what.md) (where the support graph comes from, and "the roles break ties") and [0214](0214-the-suggested-order-reads-the-insertion-check-and-tipping.md) (the choice between two groups by tipping).
- **Code:** `utils/assemblySteps.ts` (`supportStatics`, `supportGraph`, `carrierLoops`, `suggestSteps`: the order inside `orderVariants`), `utils/assemblyTree.ts` (`treeOrder`, moved there)
- **Guard:** `tests/unit/step-order.test.mjs`, `tests/e2e/276-suggested-order.spec.ts`; the earlier orders in `tests/unit/assembly-order.test.mjs`, `assembly-order-reach.test.mjs`, `assembly-order-insertion.test.mjs`

## Context

The suggested order goes bottom-up along what carries what, and among the parts that could go in the part roles decided ([decision 0140](0140-the-suggested-order-follows-what-carries-what.md)). On a kitchen-sized plan it changed its kind of work 36 times along 76 steps: fronts, then the substructure again, the plinth five steps later. A builder cannot work that way. Reproduced on an invented frame of three bays ("Musterregal": levelling pads, posts, rails, a back panel, a bottom per bay, a drawer, a door, a top): 15 steps with 12 changes of kind where 6 would do, the plinth four times, the substructure three times. Three things did it.

- **The first group in the order of the roles always won.** As soon as a part of an earlier kind became free — a plinth cover that hangs on the front posts, free once two of them stand — the order left the kind in hand for it, in the middle of the frame.
- **A loop of carriers was taken up last.** Parts that carry each other in a loop across two groups (rails that each rest with one end on the next, two of the frame and two of a carcass) could go in for neither group alone, and were taken up only when nothing else could go in: after the fronts.
- **What carries what was read from forces.** The support graph took the parts a part hands a force to in the statics of the finished piece. A member the statics rates hands its load on by its stiffness; one it cannot rate (timber without a strength class) hands it to every support by contact area. A sill that lies on a levelling pad near one end and is screwed between its two posts had the posts as carriers while its timber was not graded, and the pads once it was. The same frame got 16 steps instead of 15 when nothing changed but the strength class.

## Decision

- **What carries what is geometry and joints.** The support graph is the supports the statics finds for a part — what it lies or stands on, an end that a joint holds, a joint to a part nearer the floor — whatever each of them carries. They are read from one run of the statics in which no part is rated (`supportStatics`: every part of a material no catalogue has, with the same stand-in weight): a part that is not rated hands its load to every one of its supports, so its reactions name exactly the parts it stands on or hangs from. Only who hands load to whom is read from that run, never a number. A strength class changes how much a member carries, not what it stands on. As before, a part fastened to some of its supports needs those, a part without any support hangs on what it is joined to, and the floor and a wall are no part.
- **A kind of work is kept together.** The kinds are the groups of the part roles, in their order: plinth, substructure, back panels, carcass, end panels and fillers, worktop, appliances, drawer boxes, fronts, parts without a role (without a substructure the carcasses before the back panels). While a group of the kind in hand can go in, it does. Only when that kind is done, or waits for a part of another kind, the order goes on: to the earliest kind that has a part that can go in.
- **It comes back to an earlier kind only for a part that could not go in before:** its carrier came later (a plinth cover that hangs on the frame, a batten that lies on a bottom), it had to wait so that another part can still be put in or a fastener reached, or it was held back so that nothing tips ([decision 0337](0337-a-suggestion-is-measured-by-the-apps-own-checks-and-names-its-steps-by-what-they-install.md)). Never in the middle of another kind.
- **Parts in a loop of carriers go in together,** in the step of the first of their groups that is at its turn, whatever their roles (`carrierLoops`). No order can put one of them in before another without a temporary support.

## Consequences

- The invented frame: 14 steps, 9 changes of kind, and the same order for graded, ungraded and catalogue timber. The three returns that are left are each for a part that could not go in before.
- The suggestion costs one run of the statics more, without any finite-element solution; the run of the finished piece is still needed where the steps are measured (decision 0337).
- A file's planned steps do not change: the suggestion is worked out when it is asked for.
- Not built: an order by cabinet for a row of cabinets stored as one assembly (it has no groups but the roles); kinds of work a person names.
