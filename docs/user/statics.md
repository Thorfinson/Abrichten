# Structural check (Statik)

The structural check follows the weight of every part down to the floor and computes each board on the way. It paints the result on the boards, gives every board a rating, and reports contacts that carry nothing the app can prove.

It is a planning aid for furniture. It is not a structural calculation you can hand in. A board rated OK is not proof that it holds; read [Limits](#limits) before you rely on a result. The calculation is about the parts: how each bends, buckles and bears. It never compares a screw or a glue line with its load, and it does not compute whether the piece is stiff enough sideways, so no answer says that the piece holds: the best one is that its parts do, with what was not checked in the same sentence ([decision 0471](../decisions-log/0471-no-answer-reads-holds-for-what-was-not-looked-at.md)). The summary, the legend and what the AI assistant is told say in one line what is not checked: "Not checked: tipping over a corner, with doors or drawers open, and sliding (tipping to the front, back and sides is estimated), racking, the strength of joints, screws and hardware (only catalogue shelf pins, runner pairs and entered wall-fixing capacities are compared), the wall behind a wall fixing, loads across standing parts, impact and moving loads, shear in thick plates. Every load is taken as permanent, every support as rigid. An "OK" is no proof." (**Nicht geprüft: …**)

Where the model cannot tell (a material without values, a grain direction the rating depends on but that is not set, an elastic bed, a cantilever on its fasteners, a load path that ends in the air), the part is never shown as a plain OK: it is not checked, or it carries a note that says why its numbers are unsure.

Interface texts are quoted as the English interface shows them, with the German text in parentheses the first time.

- [Switching it on](#switching-it-on)
- [Where the results appear](#where-the-results-appear)
- [Ratings](#ratings)
- [Contact reports](#contact-reports)
- [Gaps and air](#gaps-and-air)
- [Drawers on runners](#drawers-on-runners)
- [Wall fixings](#wall-fixings)
- [Stability](#stability)
- [The load path](#the-load-path)
- [The self-check](#the-self-check)
- [How it is computed](#how-it-is-computed)
- [Limits](#limits)
- [Where this lives in the code](#where-this-lives-in-the-code)

## Switching it on

There is one switch. You can reach it three ways:

- **Static** (**Statik**) in the card at the bottom left of the canvas.
- **Panels › Analysis › Static Overlay** (**Analyse › Statik-Overlay**).
- The command palette (Ctrl+K, ⌘K on a Mac): **Toggle static overlay** (**Statik-Overlay umschalten**).

The × in the legend, **Hide the load simulation** (**Statik ausblenden**), switches it off again.

While it is on, the boards fade to a faint shade of their material colour and the result is painted over them. There is no start button: the result follows every change to the model.

**What is checked.** All parts of the assemblies that are ticked in the parts column, and the joints between them. A part you hide with the eye still counts; it only gets no colour. In the assembly workspace (Montage) the parts that the step view hides get no colour either, but the check still covers the whole piece.

## Where the results appear

### On the boards

The colours show what the legend's **Result** (**Ergebnis**) switch selects:

- **Stress** (**Spannung**): the utilisation at every point, that is the stress divided by the strength the material keeps under permanent load. 100 % means it breaks in the long run.
- **Deflection** (**Durchbiegung**): the sag at every point against its free span. 100 % means span/200.

The **Colour scale** (**Farbskala**) decides what red means:

| Scale | Green to red runs over | Use it to |
|---|---|---|
| **Absolute** (**Absolut**), the default | 0 to 100 %: green 0 %, yellow 50 %, orange 80 %, red from 100 % | See how close each board is to breaking (or to its critical sag). Red means "breaks", as the legend says. |
| **Model** (**Modell**) | 0 up to the highest value anywhere in the model. The legend shows the real percentages. | See where the hot spots are, even under light loads. Red here is "highest in this model", not "breaks": the most used board is red even at 3 %. |
| **Per board** (**Je Brett**) | 0 up to each board's own maximum | See where the load sits inside each board. |

Further:

- **Purple**: **No adequate support** (**Kein ausreichendes Auflager**).
- **Faint grey**: **not checked** (**nicht geprüft**): the model cannot rate the part, see [Ratings](#ratings).
- Parts that carry little stay see-through, so the stressed ones stand out.
- **Contours** (**Isolinien**), on by default: lines at a quarter, a half, three quarters and the top of the colour scale. They are absolute percentages only with the Absolute scale.
- **Deformation ×20** (**Verformung ×20**): draws the sag 20 times larger.

### Labels on the boards

A board rated Warning or Critical gets a label and a ring at its worst point. The ring is red when the board breaks. Examples of the label:

| Label | German | Meaning |
|---|---|---|
| max. 78 % | max. 78 % | highest utilisation |
| Breaks · 132 % | Bruch · 132 % | utilisation of 100 % or more |
| Buckling · 104 % | Knicken · 104 % | a standing panel buckles |
| Sag 9.1 mm (allowed 2.7) | Durchbiegung 9,1 mm (zul. 2,7) | critical by its sag, not its stress |
| max. 80 % · sag 3.1 mm | max. 80 % · Durchbiegung 3,1 mm | a warning where the sag weighs more than the stress |
| shelf pins overloaded · 63 kg (max. 20) | Bodenträger überlastet · 63 kg (max. 20) | the most loaded catalogue shelf pin carries more than one holds |

With Result set to Deflection, the labels show the sag.

A number beside a rating is never on the other side of its limit ([decision 0401](../decisions-log/0401-a-number-beside-a-rating-is-never-on-the-other-side-of-its-limit.md)): a utilisation is shown in whole per cent within its rating's band, so a Warning reads at most 99 % and an OK part of wood at most 76 %, and a sag over its limit is shown with the decimals it takes to read over it ("Sag 4.001 mm (allowed 4)"). Here, in the summary, the list of findings and what the assistant is told.

After the rating, a label shows the most serious of its notes, also on a board rated OK, and how many more there are, "(+2)"; the summary lists them all. In this order:

1. **Screw across 3 mm of air** (**Schraubenverbindung über 3 mm Luft**), with the joint type and the width, see [Gaps and air](#gaps-and-air): a mistake in the model.
2. **load path broken** (**Lastweg unterbrochen**): its load does not reach the floor, see [The load path](#the-load-path).
3. **contact: structural problem**, then **contact: load-bearing not proven** (**Kontakt: …**), see [Contact reports](#contact-reports).
4. **unsure: …** (**unsicher: …**) with the reason in a few words, for example "parts carry each other", "elastic bed", "tipping not checked", "hangs as a cantilever", see [The self-check](#the-self-check).
5. **contact: class unknown**, then **contact: detachable or moving on purpose**. A harmless contact is never put on the label.

A board without adequate support says so on its label (**Kein ausreichendes Auflager**); a board not checked gets no rating text unless it is selected, its grey and the legend say it. Selected, its label says why in a few words, "not checked: nothing holds its top" (**nicht geprüft: oben hält es nichts**), and the pointer on it opens the whole sentence with what to do; it is never in the red of a part that breaks, also where its numbers are over 100 %. A click on a label selects its part.

Only what fails gets a label: a part that breaks or bends too far, has no adequate support, overloads its shelf pins or wall fixings, whose load does not reach the floor, that has a joint across air or a contact that is a real problem — and the selected part and the parts on the load path the statics view shows. A warning, a doubt or a contact to look at is a small dot on the part, amber for a warning, violet for a doubt; point at it and its text opens, click it and its part is selected. Nothing is hidden: the statics view and the list of findings say it too. Labels that would cover each other move a row up or down, or give way to a dot whose text opens on hover ([decision 0285](../decisions-log/0285-the-statics-say-quietly-with-a-marker-what-is-quiet.md)). In the four-view layout the labels, the dots (and the gap and load tags) are drawn in the 3D view only, so each shows once.

### The selected board

- It always has a label, also when it is OK.
- On a rated board, blue cones under it mark where it rests: **Resting (selected board)** (**Aufliegend (gewähltes Brett)**). Pink squares mark where a joint holds it: **Joined (selected board)** (**Verbunden (gewähltes Brett)**). Yellow diamonds mark where a [wall fixing](#wall-fixings) holds it, at the forces it hands to the wall: **At the wall (selected board)** (**An der Wand (gewähltes Brett)**, in the key only when a wall fixing holds a part); no pink square is drawn there. This is the final state: a support that would have to pull is not drawn.
- Small tags mark each gap, air and contact report where it is (see [Gaps and air](#gaps-and-air)). An end that reaches into another part without a groove the outputs know, and a groove that cannot be cut as drawn, say so on their tag: "contact: … · reaches in, no groove" (**ragt hinein, keine Nut**), "… · groove cannot be cut so" (**Nut so nicht fräsbar**).
- The properties card gets a **Weight** (**Gewicht**) field on every board, and on lying boards a **Payload** (**Nutzlast**) field and the list of **Placed loads** (**Punktlasten**). Empty Weight means "from material and size"; enter the datasheet weight for an appliance. For metal or glass over 30 mm thick that has not the part role Appliance the empty field shows "?": its weight is not known, and the field's tooltip says what it weighs if it is solid ([Parts without a rating](#parts-without-a-rating)). Empty Payload means the payload per shelf from the legend, or none when the part role holds nothing (see [Loads](#loads)). Under Weight, on every board, **Deflection limit** (**Durchbiegungsgrenze**) sets the case it is checked against (see [Ratings](#ratings)); empty means by its material.

### The legend

It sits in the bar along the bottom of the canvas, beside the HUD (above it when both do not fit), while the check is on. It starts folded to its head. From top to bottom:

- The head: **Load simulation:** (**Statik-Simulation:**) and the short answer — **does not hold**, **not sure**, **parts hold, near their limits**, **parts hold** (**hält nicht**, **nicht sicher**, **Teile halten, nahe an Grenzen**, **Teile halten**), with **joints, sideways stability: not checked** (**Verbindungen, seitliche Steifigkeit: nicht geprüft**) under every answer but the first — and a chip per count in its colour: "2 critical", "6 unsupported", "4 load path broken", "1 warning", "45 unsure", "69 not checked", "59 contacts" (the contacts by class in its tooltip).
- A violet line — not known, the colour of what is unsure ([colours](features.md#colours)) — when load does not reach the floor: "Unsure: 12.5 of 340 kg do not reach the floor" (**Unsicher: … von … kg kommen nicht am Boden an**), one when parts of unknown weight are in no number, and one when several parts share an id (only one of them can be computed).
- One line on what is not checked; its tooltip has the full text.
- Result, Colour scale, a line that says what the colours mean, and a key to the markers: **Maximum** (**Höchstwert**), the two support markers, purple and grey.
- **Payload per shelf** (**Nutzlast je Fachboden**), in kg. It starts at 20 kg when the app starts and is not saved with the project; what you type applies once you pause for 300 ms. See [Loads](#loads).
- Contours and Deformation ×20.
- **Leaning 27.2 / 4.5 kg …** (**Anlehnen 27,2 / 4,5 kg …**), beside **Place load** and in both workspaces: the outside load of the [stability](#stability) check. A click opens its fields above the legend: the vertical load at the piece's furthest point (kg), the horizontal push (kg) and its height above the floor (mm). Like the payload it starts at the defaults when the app starts, is not saved with the project, and applies once you pause; **Default** (**Vorgabe**) sets it back.
- **Place load** (**Last setzen**) and **Load per click** (**Last je Klick**, 10 kg to start with). While it is on, a click on the top of a lying board puts that load there as a patch of 100 × 100 mm (smaller on a small board), drawn as an arrow with its weight. Esc ends it. Up to 50 loads per board. Change or remove them in the properties card.

The arrow next to the × unfolds the legend and folds it to its head again; the app remembers that. Unfolded, its body scrolls within the canvas. In the assembly workspace the bar with the legend stands above the step timeline, and Place load, Weight and Payload are not offered: they change the design.

### The static summary (overview)

Open it with **Panels › Analysis › Static Summary** (**Analyse › Statik-Übersicht**). It works also while the colours are off. The same places are in the list of findings with every other check, each leading back here ([findings](features.md#overlays-in-canvas-glass-cards)). It has three levels, with breadcrumbs between them: **1 Does it hold?** (**Hält es?**), **2 Where does it break?** (**Wo bricht es?**) and **3 Why, what to do?** (**Warum, was tun?**). A crumb shows once its level can be reached: level 1 alone, all three once a part is chosen. `Esc` goes back one level, and from the first it closes ([decision 0082](../decisions-log/0082-the-statics-view-has-three-levels.md)). Level 1 is a dialog like every other: the focus stays in it, and **Close** (**Schließen**) closes it; levels 2 and 3 are docked beside the model ([decision 0293](../decisions-log/0293-the-statics-overview-says-its-answer-first-and-fits-its-table.md)).

**Level 1** is the summary described here.

- One sentence answers the question: "Does not hold: 1 part without support." (**Hält nicht: 1 Teil ohne Auflager.**) when a part is critical, has no support or its load does not reach the floor, with "Also: …" for what is unsure; "Not sure: none of the checked parts breaks, but 1 part not checked." (**Nicht sicher: kein geprüftes Teil bricht, aber …**) when nothing fails but a part is not checked or unsure, load does not reach the floor, or a weight is unknown; "The parts hold by this calculation (bending, buckling, bearing); not checked: whether the joints (screws, glue) are strong enough and whether the piece is stiff enough sideways." (**Die Teile halten nach dieser Rechnung …; nicht geprüft: …**) only when none of that is so, and parts near their limit are counted. "Not sure" says the same of the joints and the sideways stability. When a free-standing piece tips with the outside load, or its stability is marginal or not sure, it goes on: "Stability: 1 piece tips (see below)." (**Standsicherheit: 1 Stück kippt (siehe unten).**).
- Below it the counts: by rating "0 critical · 1 unsupported · 0 warning · 5 OK" (every part has exactly one), and apart from them, when there are any, "not checked", "unsure", "load path broken" and the contacts. Each count in its state's colour with its dot: what fails red, not checked slate, unsure violet, OK grey without a dot. A click on a count shows only those parts; a second click shows all again.
- **All notes** (**Alle Hinweise**) and **Issues only** (**Nur Probleme**) sit in the header.
- What the answer rests on is one disclosure under the counts, closed: **Assumptions and limits (4)** (**Annahmen und Grenzen (4)**). Its head says, in violet, when the load balance is unsure or the weight of a part is unknown. Opened, it says the payload per shelf in use and where it goes; what is not checked; the load balance: "Load balance: all 340.0 kg reach the floor (or a wall fixing)." (**Lastbilanz: alle … kg kommen am Boden an (oder in einer Wandbefestigung).**), or the violet "Unsure: …" sentence of [The self-check](#the-self-check), with the note on parts of unknown weight; and the **Stability** block (see [Stability](#stability)): per piece its weight and footprint, the safety factor per direction, what makes it uncertain, and racking per plane, red when a piece tips, violet when one is marginal or not sure. It scrolls on its own, so the table keeps its room.
- When a piece tips, or its stability is marginal or not sure, one line above the disclosure says so, "Stability: 1 piece tips – show" (**Standsicherheit: 1 Stück kippt – anzeigen**), and opens it at the stability. Ids several parts share are said in violet below it.
- The weights are written as the language writes them, in the answer as below it: "55,2 kg" in German.
- One row per part with a result, worst first: Critical, No adequate support, not checked, Warning, OK; within each, the highest utilisation first.

| Column | Shows |
|---|---|
| **Part** (**Bauteil**) | the part number and name (cut in a narrow window, whole on hover), and beside it how many notes it has, with the dot of the worst. A click on that count opens them in a row under the part, the whole width; **All notes** opens every part's. The notes: contact reports, why it is not checked, air, joints across air, the shelf pins' load, a broken load path, unsure notes, the pull its joints carry ("pull in the joint to …: 16.4 kg (the joint itself is not checked)"), and what its [wall fixings](#wall-fixings) carry |
| **Rating** (**Bewertung**) | see [Ratings](#ratings); no adequate support reads **No support** (**Ohne Auflager**), the whole sentence on hover |
| **Max. utilisation** (**Max. Auslastung**) | in %, red from 100 % (it breaks); the rating beside it says the rest |
| **Group** (**Gruppe**) | the assembly |
| **Load (kg)** (**Last (kg)**) | everything the part carries, its own weight included |
| **Span (mm)** (**Spannweite (mm)**) | the free span where it sags most, "(cantilever)" (**Kragarm**) for an overhang |
| **Location (mm)** (**Stelle (mm)**) | where the maximum is, from the board's left, back and bottom: "x 282 · z 300" on a lying board is 282 mm from the left, 300 mm from the back; on a standing board the second number is the height (y) |
| **Deflection / allowed (mm)** (**Durchbiegung / zul. (mm)**) | final sag, and the allowed value (span/300, see [Ratings](#ratings)) |
| **Min. / actual thickness (mm)** (**Mindest- / Ist-Dicke (mm)**) | for a Warning or Critical part, the thickness it would need (in the colour of its rating), or "thicker does not help (own weight)", see [Minimum thickness](#minimum-thickness) |

The columns have set widths, so the table fits the dialog; in a window too narrow for them it scrolls sideways.

**Issues only** keeps every part that is not a clean OK: every rating other than OK (also not checked), every part marked unsure, every part whose load path is broken, every part with a joint across air, and every part with a contact report other than a harmless one. When nothing is left but the load balance is unsure, it says "No single part stands out – but the load balance above is unsure." (**Kein einzelnes Teil fällt auf – aber die Lastbilanz oben ist unsicher.**)

An OK part that says nothing is grey, its rating too: an "OK" is no proof, so it is never shown in green.

**Level 2.** A click on a row (or `Enter` on it) selects the part, switches the colours on, frames the camera on the part in every view, and keeps the summary open, docked on the right beside the model. It shows the part's load path: the chain of parts its load goes through, breadth first, each with its rating and what it hands on ("→ Cabinet 1 Side Left: 6.4 kg", "→ floor: 9.1 kg"), down to the floor or to where it ends ("ends here: no adequate support"). A part lying on the floor hands its load to the floor; a part held by a wall fixing hands it to the wall fixing ("→ wall fixing: 12.3 kg", **→ Wandbefestigung**), and a chain that arrives only there says "The load arrives in the wall fixing" (**Die Last kommt in der Wandbefestigung an**). On the model the chain is outlined in light blue and every other part steps back. Below it, **Other places** (**Weitere Stellen**) lists what else asks for a look, worst first; a click goes to that part's level 2. A part picked on the model while the summary is docked becomes its part.

**Level 3.** "Why here and what to do?", or a click on a part of the chain: the part's numbers (load, own weight, payload, span, utilisation, deflection, the deflection limit it is checked against with its case, "span/400 (shelf under load for years, set on the part)", thickness), where it hands its load and how each of those supports is known (see [How each support is known](#how-each-support-is-known)), its **Wall fixing** (**Wandbefestigung**: the fixings as entered, with pieces, side and capacity, and what they carry against what they hold), everything said about it (the same sentences as in the table), and **What to do** (**Was tun**): give it a support, make it thicker (or shorten the span), give the load a way to the floor where it ends, close the gap of a joint across air, more or stronger shelf pins, more or stronger wall fixings where they carry more than they hold, the capacity of a wall fixing where none is entered, enter what is missing for the check, and each contact's own advice. Nothing here is a proof; the limits are said below it.

Appliance placeholders have a row of their own, with no utilisation, place or minimum thickness: they are not rated themselves, and their notes say so (see [Parts without a rating](#parts-without-a-rating)). Parts without a known material have one too, as not checked.

### What the AI assistant is told

With every message, the assistant gets the result of the check in the window's language ([decision 0421](../decisions-log/0421-the-windows-language-is-the-apps-switching-it-changes-no-project-and-the-assistant-answers-in-it.md)), computed with the legend's payload per shelf. It is told:

- for each Warning or Critical part: the utilisation ("breaks" from 100 %), where it is on the part, the sag with the allowed value and the span, the load, and the minimum thickness;
- for each part without adequate support: "no adequate support (falls, tips or rests on one narrow point)";
- for each part not checked: why, in the summary's words;
- air and joints across air, the shelf pins' load, a broken load path with its chain, why a part has no support, the supports whose capacity is not known or exceeded, the pull in joints, and every unsure note, in the summary's words;
- the contact reports in the same sentences as the summary, harmless ones gathered on one line;
- the stability of each free-standing piece and its racking, in the summary's words (see [Stability](#stability));
- what is not checked, and ids several parts share;
- parts of unknown weight, and when load does not reach the floor, the load balance and "The statics are unsure; "ok" is no proof."

## Ratings

Every rated part gets one of five ratings; the parts that are not rated are listed under [Parts without a rating](#parts-without-a-rating). "Unsure" can come on top of any rating.

| Rating | Shown as | When | What to do |
|---|---|---|---|
| **OK** | colour only; label only when selected | utilisation below the warning limit of its material, and sag at most span/300 | Nothing on this part. OK is not proof: see [Limits](#limits). |
| **Warning** (**Warnung**) | orange outline and label | utilisation at or above the warning limit (see below), or sag more than span/300 | The material's safety margin is used up, or it sags more than furniture should. Make it thicker (the summary gives the minimum), shorten the span (a middle side, a rail, a support under it), use a stronger or stiffer material, run the grain of solid wood along the span, or carry less. |
| **Critical** (**Kritisch**) | red outline; "Breaks · …", "Buckling · …" or "Sag … (allowed …)" | utilisation 100 % or more: it breaks under permanent load. Or sag more than span/200: it sags visibly. | Change it, with the same measures as for a warning. |
| **No adequate support** (**Kein ausreichendes Auflager**) | purple; label only when selected | Nothing holds it, lying or standing (a side panel on air too); or the centre of its load is not over its supports; or its supports cover less than a tenth of its length (it rests on one narrow point); or the calculation finds no state in which its supports only push. Also an appliance placeholder its supports do not hold: none, the centre of its weight beside them, or one narrow point ([decision 0411](../decisions-log/0411-a-part-that-does-not-bend-shares-its-load-by-statics-and-an-appliance-placeholder-has-a-row-of-its-own.md)). And a standing part (a post, a side panel) whose joint to the part under it goes across air while nothing else holds its foot: it stands on nothing, also where its other joints would let it hang ([decision 0198](../decisions-log/0198-a-standing-part-whose-foot-joint-is-across-air-stands-on-nothing.md)). The summary and the assistant say which: "no adequate support: nothing holds Regal 3" (**kein ausreichendes Auflager: nichts hält …**), [decision 0164](../decisions-log/0164-a-broken-load-path-names-its-chain-and-why.md). | Look at its contact reports and at the tags of the selected board. Hold the ends (a joint with fasteners, shelf pins, a groove), close air or enter what bridges it, put a support under the load. A wall cabinet shows here too until its wall fixing is entered (see [Wall fixings](#wall-fixings)). |
| **not checked** (**nicht geprüft**); selected and in the summary with the reason: "not checked: material "…" is missing from the project, its weight is unknown", "not checked: the material has no bending strength" or "not checked: no grain direction is set, and the rating depends on it (grain along 564 mm: ok; grain along 300 mm: critical). Set the direction in the properties card." (**nicht geprüft: Werkstoff „…“ fehlt im Projekt …**, **… beim Werkstoff fehlt die Biegefestigkeit**, **nicht geprüft: keine Faserrichtung eingetragen, und die Bewertung hängt von ihr ab (…)**) | faint grey | The model cannot rate it: its material is not in the project, or the project material lacks a density, E-modulus or bending strength. It is never computed with a stand-in value. Or its material differs along and across the grain, it has no grain direction (or one along its thickness), and computed with the grain one way and the other it gets two ratings (see [Grain direction](#grain-direction)). What it carries still goes on to its supports. If its weight is unknown, every part carrying it is unsure. | Enter the material, or its missing values from the datasheet; set the grain direction in the properties card. |

**Warning limit.** A part gets a Warning once it uses 1/γ_M of its long-term strength, where γ_M is the material safety factor:

| Material group | γ_M | Warning from |
|---|---|---|
| Solid wood and wood-based panels | 1.3 | 77 % |
| Stone and glass | 2.0 | 50 % |
| Metal | 1.1 | 91 % |

**Deflection.** The sag is the final one, after years under the load (creep included). Stone, a board a stone layer bends with, and a board stone rests or hangs on may sag less: span/720 is a Warning and span/480 Critical, instead of span/300 and span/200 ([decision 0023](../decisions-log/0023-stone-deflection-limit.md)). The stone limit goes down the build-up through everything that spans under a stone top — the board under it, the battens that board is screwed to, the battens those rest on — to the first part that stands (a post, a side panel, a partition: at least half as high as it is long), which carries it and passes it no further. A ceramic appliance (part role appliance) is no stone top: what it rests on keeps its own limit ([decision 0308](../decisions-log/0308-the-stone-limit-goes-down-the-build-up-to-the-parts-that-stand.md)).

A part may name its case in the properties card, **Deflection limit** (**Durchbiegungsgrenze**), [decision 0163](../decisions-log/0163-a-deflection-limit-per-case-set-per-part.md):

| Case | Warning / Critical | Source |
|---|---|---|
| by its material (empty) | span/300 / span/200, stone and what carries it span/720 / span/480 | as above |
| **general** (**allgemein**) | span/300 / span/200 | the furniture limit the check has always used; no public furniture standard gives one |
| **shelf under load for years** (**Fachboden mit Dauerlast**): books, crockery | span/400 / span/267 | the span tables of Fine Woodworking limit a shelf to 1/400 of its span, near the 1/32 in per foot (span/384) at which the eye notices a sag; the WoodBin "Sagulator" keeps the first sag to 0.02 in per foot so that it stays below that with 50 % creep. The check's sag is the one after creep. |
| **ceramic tiles on it** (**Fliesen darauf**) | span/360 / span/240 | a substrate under ceramic tile (TCNA handbook, ANSI A108.01) |
| **stone on it** (**Stein darauf**) | span/720 / span/480 | natural stone on a framed substrate (Natural Stone Institute, TCNA); span/480 the most some setting-material makers allow |
| **own limit** (**eigene Grenze**): span/N | span/N / span/(N ÷ 1.5) | yours; N from 50 to 2,000 |

A part that is stone or carries stone keeps at least span/720, whatever it names. Glass keeps the furniture limit (the glazing standard DIN 18008-2 allows span/100, far more than a glass shelf may visibly sag), and no public source was found for a worktop: name its case (tiles, stone) or your own limit.

The sag is measured against the free span it lies in:

- between two supports: that span, between the middles of what the part bears on, as a hand calculation takes it (see [Which way the load goes](#which-way-the-load-goes));
- on an overhang: twice the overhang, but at least the span next to it.

More than span/300 is a Warning, more than span/200 is Critical (stone: 720 and 480, or the part's own case). The "allowed" value in labels and in the summary is that length divided by 300 (stone: 720, or the case's warning divisor). Spans shorter than four times the board's thickness are not checked for sag. A standing board (a rail on edge) is checked for sag in its own plane only over spans at least as long as it is high.

### Minimum thickness

For a Warning or Critical part, the summary gives the thickness at which it would be OK even with 20 % more load, rounded up to whole millimetres. A thicker board weighs more, and the advice counts that: for a lying board the stress from the load falls with the square of the thickness, the stress from its own weight only with the thickness; the sag falls with the cube and the square. For a standing board the stress and sag in its plane from the load fall with the thickness, from its own weight not at all; buckling is checked by the column rule itself at each thickness (see [How it is computed](#the-calculation-of-one-board)). A post, read in both upright planes, gets the thickness at which each plane passes: in the plane across its own the thickness is its width there, and a load on the face it grows towards moves out with that face, so its lever grows too ([decision 0432](../decisions-log/0432-a-posts-minimum-thickness-is-the-one-at-which-every-plane-it-is-read-in-passes.md)). Where no thickness helps (a panel in compression under its own weight), it says "thicker does not help (own weight)".

An example the check gives: a 19 mm chipboard shelf, about 800 mm between shelf pins, 300 mm deep, with the default 20 kg. It uses only 39 % of its strength, but its final sag is 18.1 mm against 2.7 mm allowed. It is Critical, with a minimum thickness of 41 mm. The same shelf in birch plywood 18 mm with its grain along the span sags 1.9 mm and is OK; with no grain direction set the check takes the worse way, the grain across the span, and gets 2.5 mm, still OK.

### Parts without a rating

- **Appliance placeholders**: metal or glass thicker than 30 mm with the part role **Appliance** (**Einbaugerät**), as the oven, sink, dishwasher and cooktop presets have it ([decision 0471](../decisions-log/0471-no-answer-reads-holds-for-what-was-not-looked-at.md)). The role alone says it, never the size: an appliance placed before the presets had the role is "not checked" until you choose it. They are not rated themselves and have no colour, but have a row of their own: "ok" where their supports hold them, "no adequate support" with the reason where they do not, with what carries them, the air under them and where their weight goes ([decision 0411](../decisions-log/0411-a-part-that-does-not-bend-shares-its-load-by-statics-and-an-appliance-placeholder-has-a-row-of-its-own.md)). They carry what rests on them and pass their weight on by statics, as every part that does not bend (see [Loads](#loads)). Their weight is the Weight field, else 200 kg per m³ of their box.
- **Other metal or glass thicker than 30 mm**, however large: the model does not say whether it is solid, hollow (a tube) or an appliance, so it is "not checked", its weight is not known, and what carries it is unsure for it. The step that installs it, the weight of an assembly and a variant's weight say that its weight is not known too. If it is solid, enter its Weight (the reason names it): from half of what it would weigh solid, it is computed as the solid part it is. If it is an appliance, choose that part role. So a steel plate 600 × 400 that is 31 mm thick is not checked and counts with 1.5 kg (200 kg/m³ of its box); enter its 58 kg and it is weighed and rated as steel, as one of 30 mm is without it. Draw a tube as its plates ("One piece with").
- **A loaded post whose top nothing holds**, where only that makes it fail: "not checked: nothing in the model holds its top sideways", with how much it is used as a free post and with its top held. Join its top to a part that stands without it, or enter a wall fixing (see [How it is computed](#the-calculation-of-one-board)).
- **Parts without a known material**, or whose material lacks a value the check needs, are not rated: they are "not checked", with the reason, and are in the table. Without a Weight their weight is unknown.

Two kinds of part are rated OK without a calculation:

- **A lying board on the floor**: the floor carries it all over. What stands on it presses it across its plane, and that bearing is rated ([Loads](#loads)).
- **A small block** (both sides in plan shorter than twice its thickness): it passes its load on without bending, by statics, and is asked whether its supports hold it, as every part that does not bend ([Loads](#loads)).

## Contact reports

Some contacts in the model look like supports but carry nothing the app can prove. The check does not count them, computes the boards without them, and reports each such contact once, with both of its parts.

Older notes and the CHANGELOG call this "Auflager nicht nachgewiesen". The app no longer shows those words. Today the count reads "contacts without proof" (**Kontakte ohne Nachweis**), and each report has one of five classes.

### Which contacts are supports

- **The floor**: a part whose bottom is at most 0.5 mm above it.
- **Lying on something**: a part whose bottom lies on the top of another part (their outlines overlap, no air between them, see [Gaps and air](#gaps-and-air)) rests on it. This is always a support.
- **An end face against another part** (a shelf between side panels, a rail between posts) is a support only when something holds that end:
  - a joint between the two parts that holds (next point), or
  - shelf pins on the lying part, against a standing part (a side panel). Pins entered on the side panel instead are no pins of the shelf: its end is not held there, and the report asks for them on the shelf.

  What explains a gap at the end ([Gaps and air](#gaps-and-air): glue, an elastic bed, a range of hardware) only lets the contact count across it; it holds no end by itself ([decision 0407](../decisions-log/0407-what-explains-a-gap-at-an-end-holds-no-end.md)). A glued joint holds; a bed does not, at any gap.

  A part that reaches into the other without a dado or rabbet joint holds nothing there: the workshop output cuts no groove where no joint asks for one ([decision 0090](../decisions-log/0090-one-groove-depth-in-the-statics.md)).

  An end face that only touches holds nothing up. The app looks at the ends of lying boards and of rails on edge. Parts thinner than 10 mm (backs) hold no ends.
- **A notch** at the top of a standing part (a cutout open at its top edge): a part whose bottom lies on the notch's bottom rests there (a rail laid into side panels).
- **Joints** ([decision 0020](../decisions-log/0020-a-joint-holds-only-when-it-can.md)): a dowel, biscuit, dovetail, lap or glued joint holds by its form or its glue. A butt or mitre joint holds only with a fastener entered (screw, nail, angle bracket …); without one it only presses across its seam. A **screw or pocket screw joint holds only with its screw entered**; without, which screw, and whether there is one, is not known, and it holds nothing. A fastener whose length or diameter is 0 is none ([decision 0197](../decisions-log/0197-a-fastener-of-no-size-is-none.md)), and so is one entered with a quantity of 0. **A joint the drilling list cannot make holds nothing** ([decision 0406](../decisions-log/0406-a-joint-the-drilling-list-cannot-make-holds-nothing-in-the-statics.md)): a screw or nail too short to reach from the part it goes in through into the other (the same rule as the drilling list's "too short": the part it goes in through is the one that meets the other with its face, else the one named; where none is named, it counts where it reaches from either part), and any joint between parts that touch along an edge line or at a corner only. Both are listed under the contact reports. A **dado or rabbet** holds where its groove is deeper than 1 mm, else only with a fastener. The groove is the one the 3D view, the cut list and the DXF show: in the joint's first part (Board A, the host), where the other part reaches in, as deep as it reaches in. Where the other part only touches, the depth is not known and the joint holds nothing; where the groove would go through the host or lie outside it (the let-in part entered first), it holds nothing either, and the cut list says why. All joints between the same two parts count together, in any order.
- **Elastic bed** (**Elastisches Bett (abnehmbar)**) and **laid in loose** (**Lose eingelegt**) ([decision 0021](../decisions-log/0021-press-only-joints.md)): they only press, never pull, brace nothing and hold no end. A bed fills a gap up to 5 mm; what rests on it is unsure, as the app computes it on rigid supports. The joint dialog says under the type list what each type means in the check.
- **A screw through a third part** ([decision 0123](../decisions-log/0123-a-fastener-may-go-through-a-third-part.md)): a joint between two parts that do not touch, with exactly one part between them that touches both and fills the gap (a cladding screwed through a batten into a post), holds the first part to the one between and that one to the far part, when its screws or nails are long enough to reach through both: from the outer part the fastener or the joint names, else from either. The drilling list drills the same path: a clearance hole through the first part and the part between, the rest in the far part. Without such a part between, it is a joint across air ([Gaps and air](#gaps-and-air)).
- **A drawer on its runner pair** ([decision 0121](../decisions-log/0121-a-runner-pair-carries-its-drawer.md)): see [Drawers on runners](#drawers-on-runners).
- **A part that carries nothing** ([decision 0220](../decisions-log/0220-a-part-may-say-that-it-carries-nothing.md)): a plinth facing, a cladding strip or a cover can be marked in its properties card (**Carries**: *carries nothing (facing, cladding)*; **Trägt**: *trägt nichts (Blende, Verkleidung)*). It is then never a support, by contact or by a joint, takes no payload, is no standing ground against tipping and braces nothing: not the piece against racking, not a panel against buckling ([decision 0410](../decisions-log/0410-a-part-that-carries-nothing-braces-nothing.md)). The part that lies on it says "lies on …, which carries nothing and is not counted as a support" in the list of findings and must be carried by something else. The facing's own weight still needs its way to the floor: it stands, rests on a carrying part or hangs on a joint that holds. A thin part (up to 12 mm) of the roles plinth or visible that is not marked either way and that something rests on is listed as a question: "does it really carry?".

### The kinds

| Kind (text in the report) | When |
|---|---|
| end contact without a joint, the end face only touches (**Stirnkontakt ohne Verbindung, die Stirnseite liegt nur an**) | an end face touches another part and nothing holds it |
| butt joint without fasteners, only presses across the seam (**stumpfer Stoß ohne Verbindungsmittel, leitet nur Druck quer zur Fuge**) | a butt or mitre joint is drawn, with no fastener. Also reported where it is no end contact, such as a front that would hang on a side panel by it. |
| joint of type screw with no screw entered, counts as no connection (**Verbindung vom Typ Schraube ohne eingetragene Schraube, zählt nicht als Verbindung**) | a screw or pocket screw joint without a fastener; reported also where the parts do not need it (then harmless) |
| dado or rabbet the part does not reach into (**Nut oder Falz, in die das Teil nicht eingreift …**) | a dado or rabbet is drawn, but the parts only touch |
| dado or rabbet whose groove cannot be cut as drawn (**Nut oder Falz, die so nicht gefräst werden kann …**) | the groove would go through the joint's first part or lie outside it: usually the let-in part was entered as Board A |
| the end reaches into the other part, but no dado or rabbet joint is drawn there (**die Stirnseite ragt in das andere Teil, aber dort ist keine Nut- oder Falzverbindung gezeichnet …**) | an end overlaps the other part with no groove joint; the collision check reports the overlap too |
| elastic bed, presses only and holds no end (**elastisches Bett …**); laid in loose (**lose eingelegt …**) | a bed or loose joint at an end contact |
| joint whose screws or nails are too short to reach from the part they go in through into the other (**Verbindung, deren Schrauben oder Nägel zu kurz sind …**) | none of the joint's screws or nails reaches the second part, as the drilling list finds it ([decision 0406](../decisions-log/0406-a-joint-the-drilling-list-cannot-make-holds-nothing-in-the-statics.md)) |
| joint between parts that touch along an edge line or at a corner only (**Verbindung zwischen Teilen, die sich nur an einer Kante oder an einer Ecke berühren …**) | a joint is drawn where the parts meet along an edge line or at one corner point; the drilling list says "the parts do not touch" |
| touches face to face or at an edge, and no joint is drawn between them: nothing connects them (**liegt Fläche an Fläche oder an einer Kante an, und keine Verbindung ist zwischen ihnen gezeichnet: nichts verbindet sie**) | a part that nothing holds at all touches another part and no joint is drawn between them, neither resting on the other ([decision 0124](../decisions-log/0124-a-part-nothing-holds-says-what-is-missing.md)): an end panel hung on a post by a fitting entered only as hardware, a cladding with no joint to its posts. Contacts at one edge line or point only, and parts thinner than 10 mm that are not metal (backs), are left out. |

### The five classes

To find out whether a part needs a contact, the app computes the piece once more for that part, with a screw at each of its own such contacts only ([decision 0026](../decisions-log/0026-load-path-and-contacts-per-board.md)). Nothing in your model changes, and what one part would need is never mixed with what fixes another. A part needs a contact when it is not OK or its load does not reach the floor, and the extra screw would carry it, give it a better rating, or lower its utilisation by at least a tenth. "Carried" means rated OK or Warning, with its load reaching the floor ([The load path](#the-load-path)).

| Class | Means | The app suggests |
|---|---|---|
| **load-bearing not proven** (**Tragfähigkeit nicht nachgewiesen**), amber | A part needs this contact, and with a connection there it would be carried: "Regal 3 needs it: without a connection unsupported, with one ok" (**… braucht ihn: ohne Verbindung …, mit Verbindung …**). For a screw joint with no screw entered: "… needs it: without a screw unsupported, with a screw ok; which screw is not given" (**… braucht sie: ohne Schraube …; welche Schraube, ist nicht angegeben**). | The connections that fit by the dimensions: "Possible by size (checked by geometry only, not for strength): …" (**Möglich nach Maß (nur geometrisch geprüft, die Festigkeit nicht): …**). The part keeps its rating until you add a real connection. If none fits: "Other options, check the dimensions: …" (**Weitere Möglichkeiten, Maße prüfen: …**). For a screw joint without a screw: "Recommended: screw." (**Empfehlung: Schraube.**) |
| **structural problem** (**statisches Problem**), red | A part needs it, but even with a connection it stays Critical or without support: "… needs it, but even with a connection critical (without: unsupported)" (**… braucht ihn, aber auch mit Verbindung … (ohne: …)**). Also a part without support that a connection there would not help. | "a board below or another load path (check the room)" (**Auflage darunter oder anderer Lastweg (Platz prüfen)**). A screw will not do. |
| **harmless contact** (**unkritischer Kontakt**), grey | Either "both parts are carried without this contact, the load path does not depend on it" (**beide Teile sind ohne diesen Kontakt getragen, der Lastweg hängt nicht daran**), or the part "has a finding of its own or rests on a part with one, a connection here does not change that" (**hat einen eigenen Befund oder liegt auf einem Teil mit Befund, eine Verbindung hier ändert das nicht**). | Nothing for this contact. In the second case, look at the part's own rating. |
| **detachable or moving on purpose** (**bewusst lösbar oder beweglich**), grey | One part moves: "… moves (runner)" (**… ist beweglich (Auszug)**). The app knows this from its hardware or its part role, never from its name: runner (**Auszug**), hinge (**Band**), loose shelf on pins (**Einlegeboden auf Bodenträgern**), part role Drawer box: drawer (**Schubkasten**). Or a joint says it: "… is laid in loose and is to stay removable", "… rests on an elastic bed and is to stay removable". Or two loose shelves on pins touch. | Its fitting: "check the runner: does it carry the part?" (**Auszug prüfen: trägt er das Teil?**), "check the hinge: does it carry the part?" (**Band prüfen: trägt es das Teil?**), shelf pins, or "enter the fitting (runner or hinge) that carries the part" (**Beschlag eintragen (Auszug oder Band), der das Teil trägt**); for a part laid in loose or on a bed, what carries it and keeps it removable (shelf pins, a cleat, a groove). Always followed by "No screw, bracket or dowel into the fixed part." (**Keine Schraube, kein Winkel, kein Dübel an das feste Teil.**) |
| **class unknown** (**Einstufung unbekannt**), grey | The model cannot tell. One part is not checked (its material or values are missing). Or the part "belongs to a moving part (drawer) that hangs on its fitting only, which the statics do not count as a support" (**gehört zu einem beweglichen Teil (…), das nur an seinem Beschlag hängt; den rechnet die Statik nicht als Auflager**). Or it "has a handle; the model does not tell whether it moves (runner, hinge) or is fixed" (**hat einen Griff; ob es beweglich ist …**): a handle is a hint, a fixed front has one too. Or both parts move and the model does not tell whether they are one part (then joined, a front to its box) or move against each other. | For the moving part: the connections, as for "load-bearing not proven"; for a handle only: enter its fitting. Otherwise nothing: check it yourself. No "no fastener needed" either: the model does not know. |

A drawer box and its own front count as one part when both are stored in the same assembly. Their contact is then judged like a fixed one.

### What the suggestions mean

| Suggestion | "Fits" when |
|---|---|
| shelf pins (**Bodenträger**) | this part lies, the other stands and is at least 15 mm thick there |
| cleat below (**Leiste darunter**) | the other part stands and reaches at least 15 mm below this one |
| groove (**Nut**) | the other part stands and is at least 15 mm thick there |
| angle bracket (**Winkel**) | the other part reaches at least 15 mm above or below this one. Always for a butt joint face to face. |
| screw (**Schraube**) | this part is at least 15 mm thick and the other at most 60 mm thick where the screw goes through (an 80 mm screw). Face to face: the thicker part is at least 15 mm. |
| dowels (**Dübel**) | this part is at least 15 mm thick and the other at least 15 mm there. Face to face: both at least 15 mm. |

"Fits" means only that the sizes allow it. Neither its strength nor the room around it is checked. What fits comes first, and among it first what one of the two parts already uses, marked "(already used)" (**(schon verwendet)**): the same fastener or joint type on a joint of either part, or, for shelf pins, pins anywhere in the model. For a lying part's end against a standing part, what carries it and keeps it removable (shelf pins, cleat, groove) comes before what fastens it (bracket, screw, dowels): whether the part is meant to come out, the model does not know. The app changes nothing by itself: add the connection in the joint dialog and the report goes away.

### Reading a report

A report reads "part that needs it – other part: class. kind; why. suggestion". For a shelf lying loose between two side panels the check gives:

> Regal 3 Fachboden – Regal 1 Seite links: load-bearing not proven. end contact without a joint, the end face only touches; Regal 3 Fachboden needs it: without a connection unsupported, with one ok. Possible by size (checked by geometry only, not for strength): shelf pins, cleat below, groove, angle bracket, screw, dowels.

> Regal 3 Fachboden – Regal 1 Seite links: Tragfähigkeit nicht nachgewiesen. Stirnkontakt ohne Verbindung, die Stirnseite liegt nur an; Regal 3 Fachboden braucht ihn: ohne Verbindung ohne Auflager, mit Verbindung ok. Möglich nach Maß (nur geometrisch geprüft, die Festigkeit nicht): Bodenträger, Leiste darunter, Nut, Winkel, Schraube, Dübel.

### Where reports appear

- In the summary, in the notes under the part that needs the contact, in the colour of its class: a structural problem red, load-bearing not proven and classification unknown violet (not known), the others plain. The header counts them by class, worst first: "5 contacts without proof (1 structural problem, 2 load-bearing not proven, 2 harmless contact)". **Issues only** leaves out the harmless ones; they stay in the full list and in the count.
- In the legend's header, with the same count.
- On the 3D label of the part whose end touches (or that has the loose butt joint): "contact: …" with its worst class, harmless excepted.
- On the selected part: an amber tag where the contact is, for every class.
- In what the AI assistant is told.

Each report has a stable key (both part ids and its kind), the same in the window, the AI context and a script.

### How each support is known

A contact report is a contact that carries nothing the app can prove. The contacts that do carry say how their capacity is known ([decision 0162](../decisions-log/0162-each-support-says-how-its-capacity-is-known.md)): level 3 of the summary lists, under where the part hands its load, one line per support, "to Side left: 5.6 kg, on shelf pins – proven: the most loaded pin 1.4 kg of 20 kg it holds" (**an …: … kg, auf Bodenträgern – nachgewiesen: …**).

| Status | When |
|---|---|
| **proven** (**nachgewiesen**) | compared with a capacity entered for it, and within it: catalogue shelf pins (the most loaded pin against one pin), a runner pair (what reaches it against quantity × capacity), wall fixings (pieces × capacity) |
| **exceeded** (**überschritten**) | compared, and over it; the part is Critical |
| **assumed** (**angenommen**) | counted as carrying without a capacity to compare: the floor (taken as rigid), a resting contact (the pressure across it is not checked), a joint or a groove (its strength is not checked) |
| **not known** (**nicht bekannt**) | a fitting whose capacity is what carries, with none entered: the project's own shelf pins, a runner pair or a wall fixing without a capacity |

Only a fitting with a capacity is ever proven: the app checks parts, not connections. The AI assistant is told the supports that are not known or exceeded.

## Gaps and air

How far apart two parts may be:

- **Up to 0.5 mm**: they touch. This is rounding.
- **More than 0.5 mm, up to 5 mm**: air. Air carries nothing, unless something explains it (below).
- **More than 5 mm**: apart. Nothing is reported, unless a joint claims to connect them.
- A part may sink up to 5 mm into the part below it and still rest on it. An end may reach into the other part as deep as the groove of a dado or rabbet joint between them (at most a quarter of its length); without such a joint the check looks 25 mm in, to report an end that reaches in and holds nothing.

Two things explain air:

- **Glue or a bed**: a glued joint (**Glued**, **Verleimt**) or an elastic bed between exactly these two parts fills a gap up to 5 mm.
- **Hardware**: hardware on one of the two parts whose **Bridges gap (mm)** (**Überbrückt Spalt (mm)**) range holds the width, for what that hardware bridges ([decision 0026](../decisions-log/0026-load-path-and-contacts-per-board.md)):
  - a runner or a hinge: only across a joint between the two parts, sideways (a side runner bridges no gap below a part);
  - shelf pins: only a shelf's end play against a standing part;
  - other hardware (levelling feet, shims, the project's own of kind "other"): only a gap below a part, to a part or to the floor.

For resting and end contacts, and for the floor (levelling feet), a range counts only within those 5 mm. Through a joint it counts at any width: a joint between a drawer side and the carcass side across 12.7 mm holds when the runner on one of them has a range such as 12.5–13. A part never rests on something further away than 5 mm. A runner pair binds its drawer to the parts beside it across the gap in its range without a joint ([Drawers on runners](#drawers-on-runners)); what other hardware carries is not checked.

What you see:

| Message | Where | Means | What to do |
|---|---|---|---|
| "gap 3 mm, glue bed" (**Spalt 3 mm, Kleberbett**), "gap 3 mm, elastic bed" (**Spalt 3 mm, elastisches Bett**) | light tag on the selected part | counted as a support; the glue or the bed fills it (on a bed the part is unsure) | nothing |
| "gap 12.7 mm, bridged by hardware" (**Spalt 12,7 mm, vom Beschlag überbrückt**) | light tag on the selected part | counted; the hardware bridges it | check that the range is right |
| "Air 4 mm to … – no support" (**Luft 4 mm zu … – kein Auflager**); tag "air 4 mm" (**Luft 4 mm**) | grey note in the summary; dark dashed tag on the selected part | not counted; the part is computed without it, so it may end up without support or overloaded. The rating already shows this. | close the gap, or enter the glue or the hardware range if something real fills it |
| "Air 1 mm at the end to …: the shelf pins carry it once their play is entered (Hardware Catalog › Bridges gap)" (**Luft 1 mm an der Stirnseite zu …: die Bodenträger tragen erst, wenn ihr Spiel eingetragen ist …**) | violet (not known) in the summary | a shelf on pins whose end play nothing explains | enter the play the pins allow |
| "Screw across 3 mm of air to … – connects nothing: close the gap or enter the hardware that bridges it" (**Schraubenverbindung über 3 mm Luft zu … – verbindet nicht: Spalt schließen oder den Beschlag eintragen, der ihn überbrückt**) | amber in the summary (also under Issues only), on the 3D label (also on an OK part) and as a tag | the joint connects nothing and is ignored | as the text says |

The joint type in the last message is the one drawn: screw, dowel, glued and so on. An appliance placeholder that rests only on air is shown as without adequate support. A part between 0.5 and 5 mm above the floor stands on the floor only with a hardware range; the app shows no air tag for the floor.

### The "Bridges gap (mm)" field

It is a pair of fields, from and to, in the hardware catalogue: **Panels › Production › Hardware Catalog** (**Produktion › Beschläge-Katalog**). It is in every catalogue tab and in the **Custom** (**Eigene**) tab.

- For your own hardware the range is kept with the item.
- For catalogue hardware it is kept per project. The catalogue itself has no ranges.
- It is stored when you leave the pair of fields or press Enter. An empty "to" takes the "from" value; two empty fields remove the range. Ranges run from 0 to 100 mm.
- It counts for every part that carries that hardware.

Two typical uses, from the field's hint and the check's rules:

- A side-mounted runner: 12.5–13 mm, on the drawer side or the carcass side, with a joint between the two.
- Shelf pins: a shelf drawn shorter than the inside width (more than 0.5 mm at an end) has no support on its pins until you enter the play the pins allow, for example 0–2 mm.

## Drawers on runners

A runner pair carries its drawer ([decision 0121](../decisions-log/0121-a-runner-pair-carries-its-drawer.md)). No joint between the drawer and the carcass is needed for it.

- **The drawer box** is the part that carries the runner (a hardware item of the kind runner, **Auszug**) and the parts with the part role drawer box (**Schubkasten**) that touch it, or touch those, in its assembly; another part with a runner starts a box of its own; a front with another role hangs on the box by its joints. The drawer generator puts the runner on the box's bottom.
- **Where it is mounted.** The box runs toward the front the part with the runner states, or its assembly; without one along the depth of that part (as for the pulled-out check, [decision 0302](../decisions-log/0302-a-drawer-pulls-out-toward-its-front.md)). On each side across that, the parts standing beside the whole box within the gap the runner bridges (its **Bridges gap (mm)** range), overlapping the box along its travel and in height, are what the pair is mounted on; two posts at the same gap share it. A runner without a range is mounted across the gap its box rule takes off each side (to within 1 mm); without either, it is bound to the nearest such parts within 30 mm, and the part is unsure for it.
- **What it carries.** The box's parts at its outer faces rest on the runner along their lower edge, beside those parts, over the runner's nominal length back from the box's front. The gap shows as "gap 12.7 mm, bridged by hardware" on the drawer side. A joint you have drawn between a drawer side and the carcass is kept as it is.
- **Against its capacity.** What reaches the pair is compared with what it carries: the quantity on the part (sets as counted) times its load capacity (**Tragkraft**), from the catalogue or your own item. The summary says "runner pair: carries the drawer (5 part(s)) on … / …, across 12.7 / 12.7 mm; 25.6 kg of the 30 kg it carries" (**Auszugspaar: trägt den Schubkasten …**). Over it, the part with the runner is Critical. Without a capacity it is "unsure: carries a drawer on its runner pair (25.6 kg), whose load capacity is not entered: the runner is not checked" (**unsicher: trägt einen Schubkasten auf seinem Auszugspaar …**).
- **Nothing found.** A runner with no part beside the box on one side, or on a part turned so that its travel is not level, carries nothing, and the part says so: "runner: no part stands beside the drawer within the gap it bridges (12.5–13 mm) on both sides; it carries nothing".
- **The box holds together by its joints.** A drawer bottom that only touches the drawer sides holds nothing ([Which contacts are supports](#which-contacts-are-supports)), and its contacts ask for a connection. The drawer generator makes no joints between the box's parts.

Not checked: the runner's own fixing into the sides, a drawer pulled out (the cantilever on the open runner), lifting the box off its runners; a side-mounted runner is taken at the box's lower edge too.

## Wall fixings

A wall carries something only through a wall fixing entered on the part ([decision 0091](../decisions-log/0091-a-wall-carries-only-through-a-wall-fixing.md)); the room's walls themselves are never supports, also where a part touches them.

**Entering one.** Select the part, open **Add Joint** (**Verbindung hinzufügen**) and choose **— the wall (wall fixing) —** (**— die Wand (Wandbefestigung) —**) as Board B. The dialog then lists the part's wall fixings:

| Field | Means |
|---|---|
| **Fixing** (**Befestigung**) | **Cabinet hanger** (on a rail or hooks), **Screws with wall plugs**, or **Anti-tip angle or strap** (**Schrankaufhänger**, **Schrauben mit Dübeln**, **Kippsicherung**) |
| **Wall** (**Wand**) | a wall of the room, to name it, or "the wall behind (not named)". Choosing a wall sets the side from the wall's facing. |
| **Side toward the wall** (**Seite zur Wand**) | back, front, left or right of the part, in the room's axes; back is the side with the smallest z |
| **Pieces** (**Stück**) | how many |
| **Holds kg (each)** (**Hält kg (je Stück)**) | what one holds, as the maker states it: the load for a hanger or screws, the pull for an anti-tip fixing. Empty: not known. |
| **Height mm** (**Höhe mm**) | its height above the part's bottom edge; empty: at the part's top. Used by the stability check. |

**What the check does with it:**

- A **hanger** or **screws** on a part that does not stand on the floor hold the part along its whole face toward the wall, as a joint would: it is held at the fixing and bears against the wall below it. A wall cabinet with a hanger on each side is rated, and what is screwed between its sides hangs on them. Its load goes into the wall; the load balance counts it as arrived.
- What the hangers or screws of a part carry is compared with what they hold together (pieces × capacity) when every one has its capacity: "wall fixing: 2 piece(s) carry 23.4 kg, together they hold 80 kg" (**Wandbefestigung: … Stück tragen … kg, zusammen halten sie … kg**). Over it the part is Critical. Without a capacity the part is unsure: "hangs on its wall fixing (…), whose capacity is not entered: the fixing and the wall are not checked".
- A part that stands on the floor stands on the floor: its hangers and screws carry nothing in the check, and count against tipping in the [stability](#stability) check, as anti-tip fixings do.
- An **anti-tip fixing** carries no weight. It counts only against tipping.
- Not checked: the wall itself (plugs, the wall's material), and the stresses at the fixing. Where along the face the fixing sits matters only for the stability check (its height).

## Stability

Whether a free-standing piece tips ([decision 0092](../decisions-log/0092-stability-of-a-free-standing-piece.md)). The summary has a **Stability** (**Standsicherheit**) block under the load balance, in its **Assumptions and limits**, and a piece that tips or is not sure is a line above them that opens it; the AI assistant is told the same lines. For a shelf unit of birch plywood 600 wide, 1800 high and 300 deep (two sides on the floor, a bottom and a top screwed between them, the default payload on both) the check gives:

> Boden + 3: 17.9 kg empty, 57.9 kg loaded; centre of gravity x 300 · y 912 · z 150 mm; stands on 600 × 300 mm.
> On its own it stands.
> Leaning on it (27.2 kg at its furthest point, 4.5 kg push at 900 mm), safety factor (from 1.67 ok): front 0.66 (tips), back 0.66 (tips), left 1.32 (marginal), right 1.32 (marginal)
> Racking, front plane: not braced by a fastened panel or diagonal, not checked
> Racking, side plane: braced by Seite links, Seite rechts (a fastened panel or diagonal; its strength and fastening are not checked)

A light tall unit does tip when someone pushes it: it needs an anti-tip fixing (see [Wall fixings](#wall-fixings)).

- **A piece** is what holds together: parts resting on each other, or held by a joint that holds, down to what stands on the floor. Two units side by side without a joint are two pieces. A part without support that lies in a piece counts where it lies, and the piece is uncertain. A piece that hangs on a wall fixing alone is not free-standing: "… hangs on the wall alone".
- **Its weight and centre of gravity**: every part's weight at the middle of its box, empty and loaded (with the payload and placed loads of the check). In each direction the worse of the two counts.
- **Its tipping edges**: the four sides of the extent of what stands on the floor. Front is towards the larger z (away from the back wall), left towards the smaller x.
- **On its own** it stands, or tips when its centre of gravity lies beyond an edge (a heavy top reaching forward), more than its wall fixings hold.
- **Leaning on it**: a vertical load at the piece's furthest point beyond the edge, and a horizontal push at worktop height, in the direction it would tip. The factor is the moment that holds it (its weight times the distance of its centre of gravity inside the edge, plus its [wall fixings](#wall-fixings) on the side away from that direction, pieces × capacity at their height) over the moment that tips it.
- **The outside load** is 27.2 kg (60 lb) vertical and 4.5 kg-force (10 lbf) horizontal at 900 mm. The forces are those of the US safety standard for clothing storage units (16 CFR part 1261, ASTM F2057-23): a child's weight on the drawer or door most likely to tip the unit, and a push at the highest handhold. The 900 mm worktop height is an assumption. An adult leaning on a worktop pushes more. Change them in the legend (**Leaning … kg …**, see [The legend](#the-legend)); a script sets them with `SimulationOptions.outsideLoad`. The AI assistant is told the stability with the values the window has.
- **Ratings**: **ok** from a factor of 1.67 (EN 1990: a stabilising weight taken at 0.9, a tipping load at 1.5), **marginal** (**knapp**) from 1, **tips** (**kippt**) below 1. **Held by a wall fixing of unknown capacity, not rated** where only a fixing without a capacity could hold it. **Uncertain** (**unsicher**) instead of ok when the piece has parts without support, not checked, of unknown weight, turned at an angle, or hanging on a wall fixing; the lines after it name them.
- **Not checked**: tipping over a corner of an irregular footprint, with doors or drawers open (they are not in the model), sliding, impact, a soft or uneven floor.
- **Racking**, a first indicator per vertical plane ([decision 0094](../decisions-log/0094-racking-is-braced-or-not-checked.md)): the front plane (leaning sideways) and the side plane (leaning forward or back) are "braced by …" when a sheet panel in that plane (a back panel, a side panel) spanning at least half the piece's width and height there, or a diagonal, is held by joints to two other parts or more; its strength and fastening are not checked. Otherwise: "not braced by a fastened panel or diagonal, not checked". Never "ok".

## The load path

Apart from its own rating, every part says when its load does not reach the floor, with the chain its load goes through and why the last part carries it no further ([decision 0164](../decisions-log/0164-a-broken-load-path-names-its-chain-and-why.md)): "load path broken: its load goes via Side left → Plinth and ends there: nothing holds Plinth. The rating applies to this part itself only." (**Lastweg unterbrochen: die Last geht über … und endet dort: …**). The chain is the shortest way; where the last part has a support but nothing on from it reaches the floor, it says so. A part that its joints pull up by more than it carries hands the pull on to what holds it down, and the path goes on through it; a part that is not checked passes on what it carries, so the parts above it are not broken because of it ([decision 0301](../decisions-log/0301-the-load-path-goes-on-through-a-part-its-joints-lift.md)). A shelf can be OK and still sit in a cabinet that stands on nothing. The app follows where each part's load goes, through appliance placeholders too; a loop reaches the floor only through an exit. It is a red note in the summary (also under Issues only), counted in the header and the legend, on the label, and told to the assistant. A part that is itself without support does not get the note: its rating says it.

## The self-check

Each run checks its own load balance (in German notes: the *Notbremse*). Everything that goes in (own weight, payload, placed loads) has to come out: on the floor, lost in loops, or stuck in parts without a way down (without support, or not checked). What the floor and a wall get is what each part's own calculation hands them: load a part's calculation hands on nowhere is never sent to the floor; it counts as not arriving, and the part says "unsure: its own calculation hands on … kg less than it carries" ([decision 0413](../decisions-log/0413-a-load-enters-a-part-where-it-touches-material-and-what-a-solution-hands-on-nowhere-never-reaches-the-floor.md)).

- When more than 0.5 kg does not reach the floor, the legend says "Unsure: 12.5 of 340 kg do not reach the floor". The summary adds the split: "… – 4.0 kg not counted in loops (parts carrying each other), 8.5 kg in parts without support or not handed on by a part's calculation. The numbers of these parts do not hold." (**… kg in Kreisen nicht gezählt (Teile tragen sich gegenseitig), … kg in Teilen ohne Auflager oder von der Rechnung eines Teils nicht weitergegeben. Die Zahlen dieser Teile tragen nicht.**) The assistant is told as well.
- A wall cabinet drawn without any support and without a [wall fixing](#wall-fixings) is "unsupported", so its weight never reaches the floor: with one in the model, the balance always says unsure. With a wall fixing its weight goes into the wall and counts as arrived. Parts whose weight is not known are in no number; the balance line says how many.
- **Loops** ([decision 0025](../decisions-log/0025-loops-are-closed.md)). The app computes from the top down. Where parts carry each other (overlapping parts, frames), the first pass breaks the loop at one part; what it sends to a part already computed is given to that part from the start of the next pass, and the passes repeat until what goes round no longer changes. Then nothing is lost. A loop that does not settle, such as two parts resting on each other's ends a few millimetres apart (who carries whom is not defined), keeps its loss, and its parts are marked **unsure** (**unsicher**), with one of these notes:
  - "unsure: hands 3.2 kg in a loop to …, not counted there" (**unsicher: gibt … kg im Kreis an …, dort nicht gezählt**)
  - "unsure: 3.2 kg from … are missing here (loop)" (**unsicher: … kg von … fehlen hier (Kreis)**)
  - "unsure: carries load from 2 part(s) above (e.g. …) that miss 3.2 kg from loops together" (**unsicher: bekommt Last von … Teil(en) darüber (u. a. …), denen zusammen … kg aus Kreisen fehlen**), only where that is at least 0.5 kg and 2 % of what the part carries
- **Two runs.** The check is made twice, breaking each loop the other way round.
  - A part both runs rate alike, whose utilisation differs by one percentage point or more, or whose load differs by at least 0.5 kg and at least 2 %, keeps its rating with the numbers of the worse run and is marked "unsure: depends on how a loop is broken – the other way 112 %, load 6.3 kg different" (**unsicher: hängt davon ab, wie ein Kreis aufgebrochen wird – andersherum … %, Last … kg anders**). Critical in both runs is critical.
  - A part the two runs rate differently is **not checked**, with both ratings: "not known: it carries and is carried in a loop of parts, and its rating depends on where the loop is broken (critical at 250 %; ok at 3 %). Neither is taken as its rating; the numbers shown are those of the worse way" (**nicht bekannt: es trägt und wird getragen in einem Kreis von Teilen …**). The loop has two states the check cannot choose between: which one the parts are in follows from how stiff each of them is, and every part is computed on rigid supports. It is not counted as critical; it still needs a look ([decision 0311](../decisions-log/0311-a-part-the-two-orders-of-a-loop-rate-differently-is-not-known.md), [S58](../known-defects.md)).
  - The counts in the header follow what is shown.
- **Other reasons to doubt the numbers**, each named in the summary: the part carries a part of unknown weight; it does not bend and rests on more parts than statics fixes, or carries a share of such a part, with the most that could come there; a post stands on it and its material gives no compressive strength across its plane; its own calculation hands on less than it carries; it rests on or hangs on a part turned by other than 90° (that contact is taken where the turned part's bounding box is); it rests on an elastic bed; it would tip or lift on its supports alone and is computed as held at its base by the carcass (tipping and anchoring are not checked); it hangs as a cantilever on its joints, or carries one (the moment in the fasteners and in the carrying part is not checked); it is a block fixed to the side of a part and carried by its screws, whose strength is not checked, or it carries such a block on its broad face ([Joints](#joints)); its joint would have to pull on a part nothing holds down (see below); its runner's capacity or gap range is not entered ([Drawers on runners](#drawers-on-runners)).
- **A pull needs a hold** ([decision 0122](../decisions-log/0122-a-pull-is-handed-on-only-where-it-is-held.md)). A joint that pulls (the far support of a screwed overhang) hands its pull only to a part that can take it: a joint, or a part held down by its own weight or by what it is fastened to. A pull on a part nothing holds down (a rail standing loose on a block) would be load from nowhere: that joint then only presses, and the part that gave the pull says "unsure: its joint to … would have to pull, but nothing holds … down (it would lift); computed with that joint pressing only" (**unsicher: seine Verbindung zu … müsste ziehen …**). A part on the floor pulled up by more than it weighs is computed as held down by the carcass, as before. So the balance always adds up, and no more reaches the floor than goes in.

The same model gives the same numbers whatever order its parts were drawn in.

What to do with "unsure", and with "not known" for a loop: do not trust that part's numbers. Find the parts that carry each other, make clear in the model who carries whom (remove overlaps, add the joint that is really there), or calculate it by hand.

The rules in detail are in the developer sheet [Self-check of the structural check](../dev/model/statics-self-check.md).

## How it is computed

### Lying and standing

Each part is taken as it stands in the room, after rotation. Its thickness is its smallest size.

- **Lying**: its thickness is vertical. Shelves, bottoms, tops, worktops.
- **Standing**: its thickness is horizontal. Side panels, backs, doors, posts, rails on edge. Every standing part is checked for buckling too, whatever its proportions.

### Which way the load goes

The app works from the top down: a part is computed once everything that rests on it is done. Its reactions are handed to the parts it rests on, at the real spots: at the shelf pins or along the end of a shelf, along the bottom edge of a cabinet side on a worktop, along a cladding's nail strip. The floor takes what arrives at the bottom.

Supports are described in [Which contacts are supports](#which-contacts-are-supports) and [Gaps and air](#gaps-and-air). Shelf pins carry a shelf at half of the pins entered per end: two per end with four pins, 37 mm in from the front and back edges (a quarter of the depth on shallow shelves); one in the middle with two pins, so the shelf tips; up to four per end, spread between the front and back pin. The most loaded catalogue pin is compared with what one holds (its load capacity); over it the shelf is Critical. The project's own pins have no capacity, so nothing is compared for them. Supports only push: a part that would lift off a support leaves it; a joint can also pull.

**Where a part bears** ([decision 0398](../decisions-log/0398-a-part-bears-at-the-middle-of-what-it-rests-on-and-spans-between-those-middles.md)). A part bears at the middle of what it rests on, and spans between those middles, as a hand calculation and EN practice take a span: a batten on two posts 55 wide, their middles 600 mm apart, spans 600 mm, not the 545 mm between their faces. From each edge of a support that faces a span (another support lies further that way) it bears at most its own depth in (a lying part's thickness, a standing part's height), so a thin shelf on a wide block still bears on an area. An edge that faces an overhang stays where it is: a part tips about the edge of what it rests on. Where a joint holds the part as a hinge by its row of screws, what touches that joint bears on the same row, so a screwed beam resting on a block beside its post is not clamped between the two. A standing panel, a block, a section of several parts and a part with a cut-out are read from the stresses of their grid and keep the whole of what they rest on (known defect S61). A load standing on a member within its depth of the edge of a support goes straight into that support: it is no shear in the member (EN 1995-1-1 6.1.7(3)).

### Joints

A joint that holds replaces the contact of its two parts and carries load between them. Which part carries which follows from what stands on what:

- A part **stands** when it is on the floor, or rests steadily on parts that stand. Its joints with the parts it rests on now also hold it down. Its other joints only brace it.
- A part that does not stand **hangs on its joints**: on the standing parts it is joined to, else on the parts that hang nearer to them, also from below. So a cladding nailed to a frame of battens hangs on the frame and carries nothing for it.
- A standing panel whose centre is not over what it stands on (a side panel on a rail at its front edge) is carried by its joints to steadily standing parts. That includes a part whose end or side touches it and that stands steadily on what is under it without the panel (a sill on its rails, the panel screwed to its side): the sill carries the panel, not the panel the sill. A shelf between two side panels, with nothing under it but the panels, is carried by them as before ([decision 0310](../decisions-log/0310-a-part-that-stands-without-the-part-beside-it-carries-that-part-when-it-would-tip-alone.md)).
- A joint first pushes like a contact over the area where the two parts meet: an area holds only at its points, as a part resting there does, so it does not clamp the part ([decision 0120](../decisions-log/0120-small-changes-give-small-changes.md)). Only where a part would otherwise tip or come off does it hold by its row of fasteners, as a hinge that pushes and pulls; where the rows leave the part free to turn (a narrow timber screwed along its length), the area pushes as well; where it would swing (a bracket, a shelf screwed at one end only) the row also holds the angle ([decision 0027](../decisions-log/0027-joints-hinge-first-the-pull-is-shown.md)). The row runs the way the joint spans more of the part: across a batten that crosses a rail or a post, along the edge of a shelf screwed at its edge, along a timber screwed along its length; so a frame reads the same whichever way it lies in the room and whether a post is a millimetre narrower or wider than the batten on it ([decision 0397](../decisions-log/0397-a-joints-row-of-fasteners-runs-the-way-its-region-spans-more-of-the-part.md)).
- What a joint pulls is handed on: under a screwed overhang the support under the overhang gets the lever-law load, and the far support the pull, which the summary shows. A pull goes only to what can take it ([The self-check](#the-self-check)). The joint's strength is not checked.
- A part held only as a cantilever by its joints, and the part it hangs on, are unsure: the moment in the fasteners and in the carrying part is not checked. That includes a part held by a couple inside one joint ([decision 0405](../decisions-log/0405-a-part-held-by-a-couple-in-one-joint-is-a-cantilever-and-its-pull-is-shown.md)): a shelf lying with its back on one batten and screwed down into it, the rest overhanging, presses at the front edge of the batten and pulls at its screws. The pull half of that couple is shown as what the screws hold, and "how each support is known" says what the joint carries net with the couple beside it: "to Batten: 22.1 kg, by a joint, held as a couple that presses 185.2 kg more and pulls 185.2 kg" (**an Leiste: 22,1 kg, durch eine Verbindung, gehalten als Kräftepaar, das 185,2 kg mehr drückt und 185,2 kg zieht**). A lever over two supports, the far one pulling, is no such part. A standing panel that would tip on its supports alone is computed as held at its base by the carcass, and is unsure for that.
- **A part that lies on another and does not stand without it is carried by it, where that other has a way of its own to what stands** ([decision 0312](../decisions-log/0312-a-part-that-has-a-way-of-its-own-to-what-stands-carries-what-rests-on-it.md)): a seat block screwed to a post carries the rail that lies on it, also where the rail is screwed to it. A part held only by what rests on it (a batten screwed under a top) hangs on it.
- **A part is carried where it rests on a joined part that has a way of its own to what stands and is held without it** ([decision 0404](../decisions-log/0404-a-part-is-carried-where-it-rests-on-a-part-that-has-a-way-of-its-own-and-is-held-without-it.md)), whichever of the two counts as nearer to what stands. The end of a cross batten screwed to the back of a rail that is lapped onto two posts is carried by that rail; the end of a rail screwed through a sheet into a post is carried by the sheet, also a sheet thinner than 10 mm; a post standing on a block screwed to a rail carries the board screwed down into it, though the board also lies on rails. *Held without it* means: it stands on its other supports, or they and the parts it is joined to hold it along its length (the rail on its two posts), and none of them hangs on what lies on it. Two battens that meet at a corner, the one held at its other corner only, are decided by the distance as before: a batten held at one corner only does not carry another's end at its other corner.
- **A part that hangs on what lies on it although it has a support of its own is not known** ([decision 0315](../decisions-log/0315-a-part-that-hangs-on-what-lies-on-it-although-it-has-a-support-of-its-own-is-not-known.md)). A batten under a top, screwed to it from above, with a post under one end only does not stand on that post: it is computed as hanging on the top for the rest, with its own weight. Whether it carries the top instead depends on how stiff the two are, which is not computed, so it is **not checked**: "not known: it has a support of its own at one place only, and for the rest it is held by the part that lies on it. …" (**nicht bekannt: es hat nur an einer Stelle ein eigenes Auflager …**). Give it a support at its other end, a part under it or a joint that holds there, and it carries what lies on it; a contact there without a joint is listed under the contact reports as needed. A part with no support of its own hangs and is rated, and so does a part its own supports hold along its length (a cleat screwed to a side along one edge). A part that rests on it and does not stand without it is not a support of its own.
- **A section stands together** ([decision 0316](../decisions-log/0316-a-section-stands-together-who-carries-whom-is-decided-for-it-as-one-body.md)). Parts joined along their length into one section ([decision 0305](../decisions-log/0305-parts-joined-along-their-length-are-one-section.md)) are held where any of them is held: whether the section stands, and who carries whom, is asked of all its parts together. Two battens glued face to face, one fixed with a bracket at one end and the other standing on a post at the other end, stand on the bracket and the post and carry the board that lies on them and the end of a batten that meets them. A support under one of its parts keeps carrying that part, as it would carry the part alone (a seat block under the lower of two battens glued one on the other, where the upper lies on posts). A section with a support at one end only says so on each of its parts: not known where it hangs on what lies on it, "hangs as a cantilever" where it carries it.
- **A block fixed to the side of a part is carried in shear by its joint, not bent as a cantilever** ([decision 0313](../decisions-log/0313-a-block-fixed-to-the-side-of-a-part-is-carried-in-shear-by-its-joint.md)). A block is a standing part that nothing holds but its joint to one part, along one of its upright edges, that reaches no farther from that part than the joint is high, and whose joint has at least two screws: a seat block under the end of a rail.
  - It is rated by the shear through it (1.5 × its load over its upright section, against its shear strength) and by the pressure of what sits on its top. It has no sag.
  - The post it sits on has the block's lever in its own calculation: the block's load at the post's face, and the moment of that load about the face as bending over the post's whole section. Every load is taken where it enters the block, what rests on its top at the far edge of where it rests. Where the block sits on the broad face of a part, or on a lying part, the moment is across that part's plane and is not computed; that part is unsure: "… is fixed to it as a block; the moment that block's load brings is across this part's plane and not in its calculation" (**unsicher: … sitzt als Klotz daran …**).
  - The screws are not checked: the model has their size and number, not what they hold. The block is unsure and says what they carry: "unsure: fixed to the side of … as a block and carried in shear by that joint, not bent as a cantilever: 32.2 kg on 2 screws (16.1 kg each), acting 50 mm off the face. The strength of the screws is not checked" (**unsicher: sitzt als Klotz seitlich an … Die Festigkeit der Schrauben wird nicht geprüft**). Check them by hand: each screw in shear, and the upper ones in withdrawal for the load times its distance from the face over the height between the screws.
  - A block on one screw, on glue, nails or dowels alone, or one that reaches farther than its joint is high, keeps the reading of a cantilever and its doubt.
  - **A block may sit edge on or with its broad face on the part** ([decision 0408](../decisions-log/0408-a-block-fixed-by-its-broad-face-is-a-block-too.md)): turned, it reaches out across its own plane, and is read the same way, with its doubt and its lever. A drawer front screwed flat onto its box's front piece, or the leg of a metal angle screwed flat to a side wall, is such a block too, and says what its screws carry. A part held only by its broad face to one part, on one screw or glue, with something resting on it, is unsure as a cantilever.
- A joint that holds braces a standing panel against buckling, unless the other part is in the panel's own plane (two panels glued edge to edge buckle together), and only in the direction it holds ([decision 0165](../decisions-log/0165-a-joint-braces-only-in-the-direction-it-holds.md)): where the parts meet across the panel's thickness (a batten on its face, a shelf's end against it), bracing it means holding a pull across the seam, which fasteners, glue or a form joint do; a groove alone does not hold its host, so a shelf in a dado without fasteners does not brace the side it is let into. Where they meet across another axis (a top on the panel's edge), every joint that holds braces it.
- A groove engaged and screwed holds the end as the groove alone does, as a line (a hinge): no source gives a screwed groove's stiffness against turning, and a hinge checks the shelf's span on the safe side ([decision 0161](../decisions-log/0161-a-screwed-groove-holds-as-a-line-and-braces.md)).

### Loads

- **Own weight**: volume × density, cutouts taken off (a round hole as a circle), or the Weight field. The weight shown in the properties card is the same number, "?" where it is not known. A part turned by other than 90° hands its own weight on to the parts it touches, by statics (below).
- **Payload** ([decision 0022](../decisions-log/0022-payload-by-part-role.md)): the part's own Payload field, else the legend's payload per shelf on every lying part whose top is free and whose part role holds things: carcass (shelves, bottoms, tops), drawer, worktop, and parts without a role. Substructure, plinth, back, visible part and appliance get none, nor does an appliance placeholder; the Payload field shows 0 for them. A top at least half covered by parts resting on it gets none. The payload is spread over the free part of the top.
- **Placed loads** (Place load) on lying boards whose height is their thickness.
- **What rests on it**, at its real outline. A load enters the part where it touches material: a rail laid into a notch at the top of a post bears on the notch's bottom, and the post hands it on ([decision 0413](../decisions-log/0413-a-load-enters-a-part-where-it-touches-material-and-what-a-solution-hands-on-nowhere-never-reaches-the-floor.md)).

**A part that does not bend** (an appliance placeholder, a part whose material is not known or lacks a value, a part turned at an angle, a small block) hands its loads on as a rigid body ([decision 0411](../decisions-log/0411-a-part-that-does-not-bend-shares-its-load-by-statics-and-an-appliance-placeholder-has-a-row-of-its-own.md)). On the floor the floor carries all of it, on a wall fixing alone the wall. Otherwise its supports share it by statics, each at the middle of where it holds (a shelf pin its own point): the lever law, contacts pressing only, a joint pulling too; a load off the line of two rails is taken along them. A box of 60 kg on a rail 35 mm deep at its front and a board 300 mm deep at its back gives the rail 19.6 kg and the board 40.4 kg; shared by contact area, as before, the rail got 6.2 kg. Where its supports are more than statics fixes (a box on four blocks), it is computed on equal springs, and each part that could take more says so: "unsure: carries 10 kg of box …; up to 20 kg of it could come here". A part that is not fastened is asked whether its supports hold it, as a rated part is; where they do not, it has no adequate support. A standing panel the carcass holds, and a part turned at an angle (its contacts are the boxes around where it meets other parts), are held as they are where statics would not hold them, and unsure; a part fastened by its joints alone with its load beside them hangs on their moment, unsure. The run that finds what carries what for the suggested order of the steps still hands such a part's load to every one of its supports, so none drops out there.

A lying board that rests on another lying board over at least 80 % of its area (stone on a carrier board) bends together with it; each takes its share by stiffness. A layer carries no moment at its own free end: its share builds up over one layer thickness from the end, and the board under it carries the rest ([decision 0120](../decisions-log/0120-small-changes-give-small-changes.md)). So the joint between two stone pieces is a weak place of the carrier under it, whether the pieces butt at 0 mm or leave a 3 mm joint, and the pieces themselves are rated as one piece is. A layer's utilisation is the higher of its own and its share, node by node, and its sag the worse of its own and the common one. A layer of a layer bends with the board that spans: a stone top on a bed on a thin board on the board that spans gives that board the stiffness of all of them, and each takes its share of its curvature ([decision 0306](../decisions-log/0306-a-layer-of-a-layer-bends-with-the-board-that-spans-and-a-part-bedded-over-its-whole-face-is-pressed.md)). A board under layers is held along all of each support, not only where the grid has a line ([decision 0307](../decisions-log/0307-a-board-under-layers-is-held-along-its-supports.md)).

**A part that lies on the parts below over its whole face is pressed, not bent** (at least 95 % of its face, decision 0306): cork, felt or a board in a bed under a stone top. Its load goes straight down through it, so it is rated by the highest pressure on its face against its compressive strength under a permanent load (across the grain for solid wood), and the card says "lies on … over its whole face: pressed, not bent". Where its material gives no compressive strength, it is "not checked" and says the pressure. Where it also bends with the board under it as a layer, the worse of the two counts.

**What stands on a lying part presses it across its plane, wherever the part lies** ([decision 0412](../decisions-log/0412-what-stands-on-a-lying-part-presses-it-across-its-plane-and-that-bearing-is-rated-wherever-the-part-lies.md)): on the floor, on blocks, spanning, on a board. Per standing part on its top, all it hands there over the region it touches, against the part's compressive strength across its plane under a permanent load: across the grain for solid wood, over the contact and up to 30 mm on each side along the grain where the timber goes on (EN 1995-1-1 6.1.5, k_c,90 = 1; the worse way where no grain is set); a sheet's own value where its material gives one. Where that bearing is higher than the part's bending, it is its rating, and the summary says so. A post 55 × 35 with 150 kg on a sill of spruce graded C16, 55 × 35 lying flat on the floor: 30 %, as the same sill standing on edge (before 0 %). Where the material gives no compressive strength, the pressure under a post (three times as high as its larger side in plan) is not checked: "unsure: … stands on it and presses it across its plane with … N/mm²". The bearing on the bottom of a notch and on a lying section of several parts is not rated.

**Parts joined along their length are one section** ([decision 0305](../decisions-log/0305-parts-joined-along-their-length-are-one-section.md)). Two battens glued face to face, beside each other or one on the other, or screwed beside each other at the same height with a screw, nail or dowel at least every 300 mm, are computed as one member: they share the load by their stiffness, two battens glued one on the other are the deeper beam, and each is rated from its own part of that member, against the strictest deflection limit of the two. Battens lying flat side by side sag as one ([decision 0436](../decisions-log/0436-a-lying-section-sags-as-one-its-parts-read-its-sag-where-they-are-joined.md)): each reads the sag of the pair where they are joined, the mean across their width, and its own sag only where it reaches beyond the other. Where the load lies on one batten and the supports are under the other, the pair also turns about its length; that turn is not checked. Boards wide enough to bend across as a plate (four thicknesses and more) keep their own sag. The card says "computed together with … as one section". They must touch along at least 90 % of the shorter one, be of one material with the grain the same way, and lie the same way. Screwed one on the other they are not one section: without glue that joint slips, which the check does not model, so each is computed alone and the one below carries what rests on the one above. The glue and the fasteners between them are not checked.

### Permanent load and materials

Every load is taken as permanent (EN 1995-1-1, service class 1: indoors, heated). So the strength is reduced by k_mod, and the stiffness by 1 + k_def, which gives the final sag after creep. Example: chipboard, 11 N/mm² × 0.3 = 3.3 N/mm² long-term strength; its E of 1600 N/mm² becomes 1600 / 3.25 ≈ 490 N/mm².

| Material | Bending strength f_m,k (N/mm²) | E (N/mm²) | k_mod / k_def | Source of the strength |
|---|---|---|---|---|
| Beech (Buche) | 35 | 12000 | 0.6 / 0.6 | EN 338 D35 |
| Oak (Eiche) | 30 | 11000 | 0.6 / 0.6 | EN 338 D30 |
| Spruce (Fichte) | 24 | 11000 | 0.6 / 0.6 | EN 338 C24 |
| Birch (Birke) | 35 | 12000 | 0.6 / 0.6 | EN 338 D35, assumed |
| Pine (Kiefer) | 24 | 11000 | 0.6 / 0.6 | EN 338 C24 |
| MDF, lacquered MDF | 20 | 2200 | 0.2 / 2.25 | EN 622-5, 12–19 mm |
| Chipboard (Spanplatte) | 11 | 1600 | 0.3 / 2.25 | EN 312 P2, 13–20 mm |
| HDF | 23 | 2700 | 0.2 / 2.25 | EN 622-5, 4–6 mm (a dry-process board: k_mod of MDF.LA) |
| Birch plywood (Multiplex Birke) | 40, across the face grain 34.1 | 10000, across 7452 | 0.6 / 0.8 | Handbook of Finnish Plywood, along the face grain, 15–21 mm; across: UPM declaration of performance UPM007CPR, 18 mm, 13 plies |
| OSB | 16.4, across the major axis 8.2 | 4930, across 1980 | 0.4 / 1.5 | EN 12369-1 OSB/3, >10 to <18 mm, as in West Fraser's declaration of performance UKOSB3DoPv1 |
| Oak or beech veneer plywood | 30 | 9000 / 10000 | 0.6 / 0.8 | EN 636 F30, assumed |
| HPL compact | 80 | 9000 | 0.6 / 0.8 (assumed) | EN 438-4 |
| Float glass | 45 | 70000 | 0.25 / 0 | EN 572-1; k_mod from DIN 18008-1 |
| Toughened glass (ESG) | 120 | 70000 | 1 / 0 | EN 12150-1 |
| Aluminium, steel | 150, 235 (yield) | 70000, 210000 | 1 / 0 | EN 755-2 6060 T66, EN 10025-2 S235 |
| Slate, granite, marble, ceramic | 40, 15, 10, 45 | 20000, 50000, 30000, 70000 | 1 / 0 | EN 12372 (stone scatters widely), EN ISO 10545-4 |

Values across the grain are given only where a public source gives them ([decision 0060](../decisions-log/0060-values-along-and-across-the-grain.md)); the other materials have one value. A plywood's values change with its thickness and ply count: the catalogue takes 18 mm, and a thin plywood (UPM007CPR, 6.5 mm with 5 plies: 4270 and 18.5 across) is computed too stiff and too strong across. A project material can give its own values across ("E-modulus across the grain", "Bending strength across the grain" in the materials panel: both or neither, and "Grain" ticked).

The solid-wood E values are the mean modulus along the grain of the EN 338 class whose strength they take, so that a catalogue wood is that class ([decision 0399](../decisions-log/0399-solid-wood-takes-the-values-of-its-en-338-class-and-shear-the-crack-factor.md)); clear wood is stiffer (beech 14000, birch 15000). Strengths are characteristic values (what 95 % of real boards reach), not laboratory means. Spruce weighs 420 kg/m³, the mean density of C24. A project material gets the k_mod and k_def of its category: solid wood 0.6 / 0.6, panels 0.3 / 2.25, stone, glass and metal 1 / 0. The materials panel has no field for them; a file may give them, and a value outside 0 < k_mod ≤ 1 or 0 ≤ k_def ≤ 10 is dropped (the load report says so).

A new project material starts without density, E-modulus and bending strength, and is saved only with all three ([decision 0024](../decisions-log/0024-unknown-is-not-checked.md)): the check computes with no stand-in value. In a file, a missing or unusable value is kept as "not given" (0), and parts of that material are not checked. The list of default thicknesses is separated by ";"; a comma between digits is a decimal comma ("18,5; 22").

### The calculation of one board

Each board is a two-dimensional finite-element model on a grid of rectangles. The grid has lines at the board's edges and at the edges of its supports, loads and cutouts. Elements are about 20 mm or a 24th of the longest side, whichever is larger, coarsened until a lying board has at most about 240 and a standing board about 300.

- **A lying board** is a thin plate bending under its loads (Kirchhoff plate, no shear deformation). A round hole counts as the square around it.
- **A standing board** is computed in its own plane (plane stress), with elements that bend correctly even on a coarse grid, so a rail on edge between posts gets beam stresses. **A post** (upright, its section no longer than four times its width) is computed in both upright planes and rated by the worse, so a rail's load off its axis counts whichever face the rail meets and however the frame stands in the room ([decision 0409](../decisions-log/0409-a-post-is-read-in-the-plane-its-load-comes-from.md)); what it hands on to its supports is that of its own plane.
- **A slender standing board is rated as a beam** ([decision 0314](../decisions-log/0314-a-slender-standing-part-is-rated-by-the-forces-in-its-sections-and-by-its-bearings.md)): a batten or a rail on edge, a post — more than three times as long as it is deep in part, from four times in full. Its grid gives where it rests, what each support carries, its sag and its buckling. Its rating comes from the forces in its sections, as a hand calculation takes them: bending M / W and shear 1.5 V / A where it lies along, read where they are largest (at its loads and in fine steps along it, not only at its grid lines, so a load narrower than an element is not read low), compression N / A with the bending of what acts off its axis where it stands upright; and from its bearings, on its top and on what it stands on (what the support carries over the region the two touch in, spread by 30 mm on each side along timber pressed across its grain). The stress at a single node is not rated in such a part: at the edge of a rigid support it has no limit, and it read "critical" on a batten over the edge of a pad and at the foot of a post that leans onto one edge. A panel, a block, a part with a cutout, a section of several parts and a part held sideways by its joint keep the reading of the grid. Tension across the grain at a notch or under a load hung on the lower edge is not seen in a slender part. Its cutouts (holes, notches) are taken out of the model. No grid row thinner than half an element lies next to a line where load enters; a load narrower than an element (a beam bearing on a few millimetres of a post top, a shelf pin) is read as it spreads, not at the corners of the tiny cells under it; and what rests on its top edge is checked for its bearing stress, all it hands there over the whole area it touches the edge in, against the strength along the board's height ([decision 0168](../decisions-log/0168-a-narrow-load-is-read-as-it-spreads.md), S14; [decision 0195](../decisions-log/0195-the-bearing-on-a-top-edge-is-all-a-part-hands-there-over-its-whole-contact.md), S52). Timber pressed across its grain there (a post on a batten on edge) bears over its contact and up to 30 mm on each side where the timber goes on, the effective length of EN 1995-1-1 6.1.5 ([decision 0306](../decisions-log/0306-a-layer-of-a-layer-bends-with-the-board-that-spans-and-a-part-bedded-over-its-whole-face-is-pressed.md)). How the pressure lies inside a contact is not checked.
- Cutouts are where the part's face is now, however it was modelled: a part modelled standing and laid flat keeps its cutouts.
- **Buckling**: every standing part is also checked as a column under all the load it carries, over its full width, pinned at both ends of its longest stretch without a bracing joint, by EN 1995-1-1 6.3.2 ([decision 0400](../decisions-log/0400-a-standing-part-buckles-as-a-column-of-en-1995-1-1-together-with-its-bending.md)): its compression against k_c · f_c, k_c from its relative slenderness with E_0,05 (the modulus 95 % of pieces reach, without creep) and the imperfection of real timber (β_c 0.2), across its thickness and in its plane; where a load acts off its axis (a beam on one half of a post's top, a block on its side) together with the bending that brings, σ_c / (k_c f_c) + k_m σ_m / f_m. The perfect column of Euler read a post 35 × 55, 850 mm high, at 11 % where this rule gives 20 %. Wood-based panels take the curve of solid timber with E_0,05 0.8 of their mean modulus; metal the curve c of EN 1993-1-1, stone and glass its curve d, for which no standard gives a column rule. A stretch shorter than two thicknesses counts as braced. A part whose top nothing in the model holds sideways is computed as the free post it is, buckling over twice what stands above its highest hold, with the load that comes in there and a third of its own weight, and its note says so ([decision 0471](../decisions-log/0471-no-answer-reads-holds-for-what-was-not-looked-at.md)). A wall fixing holds a top, and so does a part that would still stand without this one: a top on four legs holds each leg. A part that carries less than half a kilogram up there is read as with its top held. Whether the whole frame sways is not computed. A hole does not reduce the width taken for buckling.
- **Contact**: supports only push. The app repeats the solution up to 24 times, letting go of supports that pull and taking up those the board sinks into. If no state settles, the board has no solution and is rated "No adequate support".
- **Utilisation**: the largest principal stress against the strength for tension or compression. In a lying board both are the bending strength. For a material that differs along and across the grain, see [Grain direction](#grain-direction).
- **Deflection** as described under [Ratings](#ratings). A lying board narrower than twice its thickness (a 40 × 60 timber) is a beam: only its bending along its length counts. From twice to four times its thickness wide, its bending across counts in proportion, so a board a few millimetres wider does not jump from a beam to a plate.

The unit tests check the plate model against textbook plate and beam results, the plane-stress model against a column and a rail on edge worked out by beam theory, and the section reading against a batten and a post worked out by hand.

### Grain direction

The grain direction is set in the properties card, along one of the two sides of the part's face. Whether the check uses it depends on the material ([decision 0060](../decisions-log/0060-values-along-and-across-the-grain.md)):

- **Solid wood** always differs along and across the grain. Without values of its own across, it has E/30 across the grain; its strength across the grain in tension and compression and its shear strength are those of its strength class of EN 338:2009 (a grade, or the class a catalogue wood is taken from), the shear strength with the crack factor k_cr = 0.67 of EN 1995-1-1 6.1.7; of a solid wood whose class is not known, the safe side of the table: f_v at most 4.0 and f_m / 6 below, f_t,90 at most 0.4 and f_m / 60 below, f_c,90 0.11 of f_c,0 ([decision 0399](../decisions-log/0399-solid-wood-takes-the-values-of-its-en-338-class-and-shear-the-crack-factor.md)). Its shear modulus is E/16. Its utilisation is the quadratic interaction of stress along the grain, across it and in shear (Norris).
- **A material with values across the grain** that differ from those along (birch plywood, OSB, a project material with its own values) is computed with each set in its direction. Its shear modulus is √(E·E_across) / (2(1 + ν)), and each direction is held against its own strength: the stress across counts in proportion to the strength across.
- **Every other material** has one value and is the same in every direction. Its grain direction changes nothing in the check.

So turning a part of the first two kinds by 90° changes its result: a beech shelf of 564 mm with its grain along the span is OK, with its grain across the span Critical; an OSB shelf as well.

**No direction set** ([decision 0061](../decisions-log/0061-no-direction-is-computed-both-ways.md)). A part of such a material without a grain direction, or with one along its thickness, is not computed in the favourable case. The check computes it twice, with its grain along each side of its face:

- the same rating both ways: the part keeps it, with the numbers of the worse way (a birch plywood shelf usually);
- two different ratings: the part is **not checked**, with both: "not checked: no grain direction is set, and the rating depends on it (grain along 564 mm: ok; grain along 300 mm: critical). Set the direction in the properties card." Its contact reports are "class unknown". What it carries still goes on, as computed the worse way.

**Required in the workshop output** ([decision 0062](../decisions-log/0062-required-grain-is-derived.md)). Where the check uses a part's direction, the cut list (screen, print, CSV) and the shop drawings say "längs – Pflicht (Statik)" (**along – required (statics)**), the DXF puts its arrow on the layer GRAIN_REQUIRED and adds "grain direction required (statics)" to the part's text, and the sheet layout never turns the part, also with **Allow 90° rotation** ticked; it lays its grain along the sheet's grain (**Sheet grain along**). This is derived each time from the part and its material; nothing is stored on the part.

### Caching and speed

Each board's solution is kept in memory, keyed on everything it depends on (size, material, supports, the loads coming in …), up to 600 solutions. A change re-solves only the boards it reaches. A whole run is made twice (see [The self-check](#the-self-check)), and once more when there are contacts to classify.

Speed after a change was not timed for this page. The developer sheet on the self-check gives about 0.3 s for a run from scratch and about 0.23 s after a change of the payload, for the project measured there; loops add a few passes, and every part that needs a contact one more run. The check runs on the same thread as the interface; the payload typed in the legend applies after a pause of 300 ms.

## Limits

Read every result with these in mind. A missing warning is not proof.

- **No safety factor on the loads.** 100 % means it breaks under permanent load at the characteristic strength. Buckling, shear and bearing follow EN 1995-1-1 (the column rule of 6.3.2, the crack factor of 6.1.7, the bearing length of 6.1.5) in the same convention: strengths × k_mod, no partial factor on the load or the material. The material factor only sets where the Warning starts. The 20 % margin is only in the minimum thickness.
- **Joints and fasteners have no strength.** Any joint that holds carries whatever load comes; the pull in it is shown, not checked. Of the load capacities, only catalogue shelf pins and runner pairs are compared; the project's own shelf pins are not.
- **Drawer runners** carry their drawer box closed, against their capacity where it is entered ([Drawers on runners](#drawers-on-runners)); a drawer pulled out and the runner's fixing are not checked.
- **Fittings that are not joints** (a push-on fitting, a hinge, a cam connector entered only as hardware) connect nothing in the check; a part held only by one is without support and names the fitting and the parts it touches. A panel hung on fittings is carried when each joint to a part it hangs on has the fittings there as its fastener: a flat connector per fitting, with the fitting's width and length; state them there once, not also as hardware on the panel ([decision 0303](../decisions-log/0303-a-panel-hung-on-fittings-is-held-where-its-joints-say-so.md)).
- **Wall mounting** counts only through a [wall fixing](#wall-fixings) on the part; the wall itself is not checked, and a fixing's capacity is compared only where it is entered. A wall cabinet without one is "unsupported", and its weight shows as not reaching the floor.
- **Tipping of the whole piece** is estimated about the four sides of its footprint against a stated outside load ([Stability](#stability)); over a corner, with doors or drawers open and by sliding it is not checked. **Racking** is only indicated: braced by a fastened panel or diagonal, or not checked ([Stability](#stability)); the strength of a brace and the stiffness of the joints are not checked. A standing panel that would tip on its supports alone is taken as held by the carcass, and marked unsure for it.
- **Elastic beds**: a part on cork or silicone is computed as on rigid supports, and marked unsure.
- **Loads across a standing board** (a door pulling on its hinges, someone leaning on a side) are not computed; only buckling is.
- **Dynamic loads**: no impact, no one sitting or standing on a worktop.
- **Payload by part role**: a rail or batten without a role still gets the payload per shelf; give it the role Substructure.
- **Rigid supports**: every board is solved on supports that do not give, so how a load splits between two carriers is an estimate. A part that does not bend on more supports than statics fixes hands on one state (equal springs) and says the most each could take. A part bears at the middle of each support, at most its depth in from an edge that faces a span: that is this app's convention for where a bearing lies, chosen to give the span a hand calculation takes; no standard sets the depth limit. Standing panels, sections of several parts and parts with a cut-out still span between the faces of their supports (known defect S61).
- **Thick plates**: no shear deformation.
- **Frames and loops** (posts, beams, rails carrying each other): loops are closed by repeated passes, but every board is still solved on its own, on rigid supports; see [The self-check](#the-self-check). The whole structure is not solved at once: that needs a 3D model of the piece with joint stiffnesses that have a source ([decision 0166](../decisions-log/0166-the-whole-structure-is-not-solved-at-once-yet.md)).
- **Shapes**: a part turned by other than 90° steps is not checked: it touches the parts its real box touches, and its load goes on to them, but its own strength is not computed ([decision 0309](../decisions-log/0309-a-part-turned-at-an-angle-touches-by-its-real-box-and-is-not-rated-from-its-bounding-box.md)); its cutouts are not in the model. Placed loads count only on lying boards whose height is their thickness.
- **Direction of the material**: only solid wood and materials with values across the grain depend on the direction; veneered plywood, MDF, chipboard and the others are the same in every direction. A part without a direction is computed both ways, and not checked where the two differ. A plywood's values across are those of 18 mm whatever its thickness. Shear across the thickness (rolling shear) is not computed.
- **Hard limits**: 0.5 mm, 5 mm and 1 mm decide touching, air and grooves; 25 mm is how far the check looks for an end in another part without a groove joint; 30 mm is the most a runner without a range is bound across, and the thickest a metal or glass part is before its size no longer says whether it is solid (see [Parts without a rating](#parts-without-a-rating)). They answer "does it carry?"; the collision check answers "is it cut too big?" from 0.01 mm, so a part drawn 0.3 mm into another is a collision and still a contact; where the two must agree (grooves, an end reaching into a part) a test holds it ([decision 0160](../decisions-log/0160-two-touching-limits-for-two-questions.md)). A part moved by a fraction of a millimetre across one of these can change its rating. Elsewhere small changes give small changes: a stone joint 0, 1 or 3 mm wide, a support moved by a few millimetres or a rail a few millimetres wider move the results a little, not by a jump ([decision 0120](../decisions-log/0120-small-changes-give-small-changes.md), `tests/unit/sim-smooth.test.mjs`). One further step remains: a span shorter than four thicknesses is not checked for deflection.
- **Grooves weaken nothing**: a part with a groove or rebate is computed with its full thickness.
- **Climate**: indoors and heated only (service class 1).

The defects known in the check, with their state, are listed under "Load simulation" in [Known defects](../known-defects.md).

## Where this lives in the code

Paths are relative to `src/renderer/src/`.

| What | Where |
|---|---|
| Load path, supports, end contacts, joints (`fastenedJoint`, `pairJoints`, through a third part `throughJoints`), gaps (`gapExplainer`), runner pairs (`bindRunners`, `runnerStatic`), what a part nothing holds touches (`reportBareContacts`, `fittingsNotRead`), payload (`takesPayload`), cutouts (`cutoutBoxes`), contact classes (`withContacts`), the load path to the floor (`loadPathEnds`), loops (`loopPasses`), pulls nothing holds (the rounds in `simulateOnce`), two runs and load balance (`simulateStatics`) | `services/static-sim.ts` |
| The path of a fastener through a third part, for the statics and the drilling list | `utils/fastenerPath.ts` |
| The model of one board: plate, plane stress, buckling, deflection limits, joint modes and the row of a joint (`rowAlongA`, `FeOutcome.couples`), where a part bears (`bearingSpan`), layers and their free ends (`layerShare`, `hostMoments`, `layerField`) | `services/static-fe.ts` |
| Plate and plane-stress elements, grid, band solver, contact iteration | `utils/fe/plate.ts`, `utils/fe/planeStress.ts`, `utils/fe/grid.ts`, `utils/fe/band.ts`, `utils/fe/contact.ts` |
| Ratings, minimum thickness, colour scale, the deflection cases with their sources (`DEFLECTION_CASES`), the column rule of buckling (`columnUtilisation`), the numbers shown beside a rating (`shownPercent`, `sagDigits`) | `services/static-calc.ts` |
| How each support is known (`carriedByOf`, `BoardStatic.carriedBy`), why a part has no support (`whyNotHeld`, `BoardStatic.unsupported`), the chain of a broken load path (`loadPathEnds`), the contact limits together (`CONTACT_LIMITS`) | `services/static-sim.ts`; the words `services/contactText.ts` (`carriedByLines`, `unsupportedText`, `loadPathText`, `deflectionLimitText`) |
| How a part that does not bend hands its load on (`rigidShare`, `rigidReactions`), a load on a turned part where it is (`onRealPart`), the bearing of what stands on a lying part (`pressedAcross`), where the balance puts what a part does not hand to others (`balanceShare`) | `services/static-sim.ts`, `services/static-turned.ts` |
| Where a line or point load enters a standing board's material (`loadPieces`) | `utils/fe/planeStress.ts` |
| Narrow loads and bearing on a standing board (`rowSnap`, `loadNodes`, `bearingOnTop`, `bearingOnSupports`); a slender one rated by its sections (`beamShare`, `sectionUtilisation`) | `services/static-fe.ts`, `utils/fe/sections.ts` |
| A block fixed to the side of a part (`bracketOf`, `bracketResult`) | `services/static-bracket.ts` |
| Stability of a free-standing piece: pieces, centre of gravity, tipping edges, factors (`pieceStability`, `DEFAULT_OUTSIDE_LOAD`, `STABILITY_REQUIRED`); its words (`stabilityLines`) | `utils/stability.ts`; `services/static-sim.ts` `stabilityParts`; `services/contactText.ts` |
| Sentences of the contact reports, the unsure notes, not checked, the pull | `services/contactText.ts`, with the words in `i18n/en.json` and `i18n/de.json` (keys `sim.*`, `joints.statics.*`, `hardware.bridges*`) |
| Wall fixings: what carries (`carriesWeight`), where it holds (`wallSupport`), what it carries (`wallLoadOf`, `BoardStatic.wallLoad`) | `services/static-sim.ts`; the fields `types/furniture.ts` `WallFixing`, the dialog `components/panels/WallFixingForm.tsx` |
| Strengths, stiffnesses, k_mod / k_def (`permanentMaterial`), the values of a timber class of EN 338 across the grain and in shear (`strengthClassOf`, `timberValues`), the column curve (`columnCurve`), γ_M, the values a material must give (`missingValues`, `cleanMaterialValues`), whether it differs along and across the grain (`grainDependent`) | `data/materials.ts`; the thickness list: `parseNumberList`, `utils/units.ts` |
| How the check uses a part's grain direction, and when the outputs require it (`grainUse`); a part without one computed both ways (`grainWays`) | `utils/grainUse.ts`, `services/static-sim.ts`; the cut list's words `utils/cuttingDims.ts` `grainText` |
| Gap ranges (`bridgesOf`), shelf pins and moving parts (`hasShelfPins`, `shelfPinCount`, `carriesHardware`) | `data/hardware.ts` |
| Which parts and joints are checked (`staticInputs`) | `utils/activeParts.ts` |
| One shared run, legend settings | `store/useStaticStore.ts` |
| Colours, labels, markers, placed loads | `components/overlays/StaticOverlay3D.tsx`, `components/overlays/staticFieldGeometry.ts` |
| Legend | `components/overlays/StaticLegend.tsx` |
| Weight, Payload and Placed loads in the properties card | `components/overlays/BoardLoadField.tsx` |
| Static summary | `components/panels/StaticSummaryPanel.tsx` |
| Bridges gap field | `components/panels/HardwarePanel.tsx` |
| What the AI assistant is told | `services/chat.ts` |

The tests are in the repository root under `tests/unit/` (`sim-*.test.mjs`, `statics-selfcheck.test.mjs`, `statics-balance.test.mjs`, `fastener-path.test.mjs`, `calc-static.test.mjs`, `grain-required.test.mjs`) and `tests/e2e/29-static-heatmap.spec.ts`, `43-gap-rule.spec.ts`, `51-statics-honest.spec.ts`, `75-grain.spec.ts`, `125-statics-proof-and-limits.spec.ts`; this wave's unit tests `sim-mesh`, `sim-proof`, `sim-deflection`, `contact-limits`.
