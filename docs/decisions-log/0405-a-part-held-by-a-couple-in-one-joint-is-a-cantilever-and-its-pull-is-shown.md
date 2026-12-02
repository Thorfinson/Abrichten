# 0405. A part held by a couple in one joint is unsure as a cantilever, the couple's pull is shown, and a joint says what it carries net

- **Status:** Accepted, 2026-12-02. Supersedes in part [0027](0027-joints-hinge-first-the-pull-is-shown.md): the doubt "hangs as a cantilever" was given for the solver's mode `clamped` only, and a pull was shown net per part.
- **Code:** `services/static-sim.ts` (`heldByCouple`, `Outcome.couple`, `fromFe`: `BoardStatic.pulls`; `simulateOnce`: the notes `eingespannt` and `einspannung`; `carriedByOf`: `CarriedBy.kg`, `CarriedBy.couple`); the words `services/contactText.ts` `carriedByLines` (`sim.proof.couple`)
- **Guard:** `tests/unit/sim-couple.test.mjs`; the controls in `tests/unit/sim-gaps.test.mjs` (a glued top on two posts) and `tests/unit/statics-balance.test.mjs`

## Context

Decision 0027 makes a part held only as a cantilever by its joints unsure ("hangs as a cantilever"), and the part it hangs on too ("carries a cantilever"), because the moment in the fasteners and in that part is not checked (S21). It gave that doubt where the solver held the part in its mode `clamped`. A part can also be held by a couple in the mode `fastenedArea` (the joint's area presses beside its row of fasteners, which pulls), and a standing part by the row of its joint alone.

A structural review on 2026-12-02 found such parts reading a clean "ok", invented: a shelf 300 deep with 20 kg lying with its back 40 mm on one batten and screwed down into it with three screws. The rest of it overhangs; it is held by a couple of some 185 kg inside the batten's 40 mm. The shelf and the batten read ok without a note, and the answer of the statics view was "holds". The pull in the screws was shown nowhere: the pull was netted per part, and inside one part the pressing half of the couple outweighs the pulling half. The level of what carries the shelf said "to the batten: 207.4 kg, by a joint", the pressing half, for a shelf of 22 kg; a beam of 61.5 kg read 373 kg. A rail on edge lying with 60 mm on a post top, screwed down, the rest overhanging, read the same way.

## Decision

- **A part is held by a couple** where the solver clamped it (mode `clamped`, as before), or where, with its base not held by the carcass assumption, it hands everything to one part, by joints, which both press and pull there, each at least a tenth of all it carries, and those joints do not hold the centre of its load (`whyNotHeld`): without the couple it would turn about the joint. Whatever mode the solver held it in, so it does not depend on which mode that is.
- **Such a part is unsure as a cantilever, and the part it hangs on carries a cantilever,** as decision 0027 has it, also where the couple sits inside the width of one support.
- **The pull half of its couple is shown** as what its fasteners hold (`BoardStatic.pulls`), also where the pressing half is in the same part. Other parts keep the pull net per part, so a row of screws that twists a little along itself shows no pull.
- **What a joint carries is said net:** what presses less what pulls at that part (`CarriedBy.kg`), and, for a part held by a couple, the couple beside it (`CarriedBy.couple`): "to the batten: 22.1 kg, by a joint, held as a couple that presses 185.2 kg more and pulls 185.2 kg – assumed: the joint's strength is not checked".
- **Not changed:** a lever over two supports, the far one pulling, the near one pressing, has its pull shown and no doubt: two places hold it as hinges (decision 0027). A beam on two supports whose joints also clamp it a little is no cantilever.

## Consequences

- Files are read as they are. A part lying on one support and screwed down into it, or screwed at one place with the rest overhanging, now reads "unsure: hangs as a cantilever …", the part under it "carries a cantilever", the answer of the statics view is "not sure" where it was "holds", and the pull is in the summary. Their utilisation and sag do not change. In the published example the two legs of each of the two steel angles under the oven: each horizontal leg hangs as a cantilever on its vertical leg, whose bending across its plane from that moment is not computed.
- What carries a part held by a couple reads less, the net load (the shelf above 22.1 kg, not 207.4 kg); for every other part the number is the net load too, which differs from the old one only where a joint also pulled.
- The fasteners' strength is still not checked: the pull and the couple are said, not compared with a capacity ([spec 10](../specs/10-bracing-joints-loads.md), point 2).
- Which mode holds a part is the solver's matter (`services/static-fe.ts`); this rule reads what the solution hands on, so a change there that holds a joint as a hinge first changes nothing here.
