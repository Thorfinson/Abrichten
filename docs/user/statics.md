# Structural check (Statik)

The structural check follows the weight of every part down to the floor and computes each board on the way. It paints the result on the boards, gives every board a rating, and reports contacts that carry nothing the app can prove.

It is a planning aid for furniture. It is not a structural calculation you can hand in. A board rated OK is not proof that it holds; read [Limits](#limits) before you rely on a result.

Interface texts are quoted as the English interface shows them, with the German text in parentheses the first time.

- [Switching it on](#switching-it-on)
- [Where the results appear](#where-the-results-appear)
- [Ratings](#ratings)
- [Contact reports](#contact-reports)
- [Gaps and air](#gaps-and-air)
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
| **Model** (**Modell**), the default | 0 up to the highest value anywhere in the model. The legend shows the real percentages. | See where the hot spots are, even under light loads. Red here is "highest in this model", not "breaks". |
| **Per board** (**Je Brett**) | 0 up to each board's own maximum | See where the load sits inside each board. |
| **Absolute** (**Absolut**) | 0 to 100 %: green 0 %, yellow 50 %, orange 80 %, red from 100 % | See how close each board is to breaking (or to span/200). |

Further:

- **Purple**: **No adequate support** (**Kein ausreichendes Auflager**).
- **Faint grey**: **not checked** (**nicht geprüft**).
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

With Result set to Deflection, the labels show the sag.

Three notes are added to a label with "·", also on a board rated OK:

- **unsure (loop)** (**unsicher (Kreis)**): its numbers do not hold, see [The self-check](#the-self-check).
- **contact: …** (**Kontakt: …**) with the worst class of its contact reports, see [Contact reports](#contact-reports). A harmless contact is never put on the label.
- **Screw across 3 mm of air** (**Schraubenverbindung über 3 mm Luft**), with the joint type and the width, see [Gaps and air](#gaps-and-air).

A board without adequate support or not checked gets no rating text unless it is selected; its colour and the legend say it. The three notes above still show on it.

### The selected board

- It always has a label, also when it is OK.
- On a rated board, blue cones under it mark where it rests: **Resting (selected board)** (**Aufliegend (gewähltes Brett)**). Pink squares mark where a joint holds it: **Joined (selected board)** (**Verbunden (gewähltes Brett)**). This is the final state: a support that would have to pull is not drawn.
- Small tags mark each gap, air and contact report where it is (see [Gaps and air](#gaps-and-air)).
- The properties card gets a **Weight** (**Gewicht**) field on every board, and on lying boards a **Payload** (**Nutzlast**) field and the list of **Placed loads** (**Punktlasten**). Empty Weight means "from material and size"; enter the datasheet weight for an appliance. Empty Payload means the payload per shelf from the legend.

### The legend

It sits at the bottom centre of the canvas while the check is on. From top to bottom:

- The title **Load simulation** (**Statik-Simulation**) and the counts: "2 critical · 1 warning · 0 unsupported" (**kritisch · Warnung · ohne Auflager**), then, when there are any, "· 3 not checked", "· 2 unsure" (**unsicher**) and "· 5 contacts without proof (…)" (**Kontakte ohne Nachweis**).
- An amber line when load does not reach the floor: "Unsure: 12.5 of 340 kg do not reach the floor" (**Unsicher: … von … kg kommen nicht am Boden an**).
- Result, Colour scale, a line that says what the colours mean, and a key to the markers: **Maximum** (**Höchstwert**), the two support markers, purple and grey.
- **Payload per shelf** (**Nutzlast je Fachboden**), in kg. It starts at 20 kg when the app starts and is not saved with the project. See [Loads](#loads).
- Contours and Deformation ×20.
- **Place load** (**Last setzen**) and **Load per click** (**Last je Klick**, 10 kg to start with). While it is on, a click on the top of a lying board puts that load there as a patch of 100 × 100 mm (smaller on a small board), drawn as an arrow with its weight. Esc ends it. Up to 50 loads per board. Change or remove them in the properties card.

The arrow next to the × folds the legend to its title row; the app remembers that. In the assembly workspace the legend sits above the step timeline, and Place load, Weight and Payload are not offered: they change the design.

### The static summary (overview)

Open it with **Panels › Analysis › Static Summary** (**Analyse › Statik-Übersicht**). It works also while the colours are off.

- The header has the same counts as the legend, and **Issues only** (**Nur Probleme**).
- A line says the payload per shelf in use. The next line is the load balance: "Load balance: all 340.0 kg reach the floor." (**Lastbilanz: alle … kg kommen am Boden an.**), or the amber "Unsure: …" sentence of [The self-check](#the-self-check).
- One row per rated part, worst first: Critical, No adequate support, Warning, OK, not checked; within each, the highest utilisation first.

| Column | Shows |
|---|---|
| **Part** (**Bauteil**) | the part number and name, with its notes underneath (contact reports, air, joints across air, unsure) |
| **Group** (**Gruppe**) | the assembly |
| **Load (kg)** (**Last (kg)**) | everything the part carries, its own weight included |
| **Span (mm)** (**Spannweite (mm)**) | the free span where it sags most, "(cantilever)" (**Kragarm**) for an overhang |
| **Max. utilisation** (**Max. Auslastung**) | in %, coloured on the absolute scale |
| **Location (mm)** (**Stelle (mm)**) | where the maximum is, from the board's left, back and bottom: "x 282 · z 300" on a lying board is 282 mm from the left, 300 mm from the back; on a standing board the second number is the height (y) |
| **Deflection / allowed (mm)** (**Durchbiegung / zul. (mm)**) | final sag, and the allowed value (span/300, see [Ratings](#ratings)) |
| **Min. / actual thickness (mm)** (**Mindest- / Ist-Dicke (mm)**) | for a Warning or Critical part, the thickness it would need (in red), see [Minimum thickness](#minimum-thickness) |
| **Rating** (**Bewertung**) | see [Ratings](#ratings) |

**Issues only** keeps every part that is not a clean OK: every rating other than OK (also not checked), every part marked unsure, every part with a joint across air, and every part with a contact report other than a harmless one. When nothing is left but the load balance is unsure, it says "No single part stands out – but the load balance above is unsure." (**Kein einzelnes Teil fällt auf – aber die Lastbilanz oben ist unsicher.**)

A click on a row selects the part and closes the summary.

Parts without a rating are not in the table: appliance placeholders and parts without a known material (see [Parts without a rating](#parts-without-a-rating)).

### What the AI assistant is told

With every message, the assistant gets the result of the check in the project's language, computed with the legend's payload per shelf. It is told:

- for each Warning or Critical part: the utilisation ("breaks" from 100 %), where it is on the part, the sag with the allowed value and the span, the load, and the minimum thickness;
- for each part without adequate support: "no adequate support (falls, tips or rests on one narrow point)";
- air and joints across air, and every unsure note;
- the contact reports in the same sentences as the summary, harmless ones gathered on one line;
- when load does not reach the floor, the load balance and "The statics are unsure; "ok" is no proof."

It is not told that a part is not checked.

## Ratings

Every rated part gets one of five ratings; the parts that are not rated are listed under [Parts without a rating](#parts-without-a-rating). "Unsure" can come on top of any rating.

| Rating | Shown as | When | What to do |
|---|---|---|---|
| **OK** | colour only; label only when selected | utilisation below the warning limit of its material, and sag at most span/300 | Nothing on this part. OK is not proof: see [Limits](#limits). |
| **Warning** (**Warnung**) | orange outline and label | utilisation at or above the warning limit (see below), or sag more than span/300 | The material's safety margin is used up, or it sags more than furniture should. Make it thicker (the summary gives the minimum), shorten the span (a middle side, a rail, a support under it), use a stronger or stiffer material, run the grain of solid wood along the span, or carry less. |
| **Critical** (**Kritisch**) | red outline; "Breaks · …", "Buckling · …" or "Sag … (allowed …)" | utilisation 100 % or more: it breaks under permanent load. Or sag more than span/200: it sags visibly. | Change it, with the same measures as for a warning. |
| **No adequate support** (**Kein ausreichendes Auflager**) | purple; label only when selected | Nothing holds it; or the centre of its load is not over its supports; or its supports cover less than a tenth of its length (it rests on one narrow point); or the calculation finds no state in which its supports only push. Also a rail on edge with no support at all, and an appliance placeholder that rests only on air. | Look at its contact reports and at the tags of the selected board. Hold the ends (a joint with fasteners, shelf pins, a groove), close air or enter what bridges it, put a support under the load. |
| **not checked** (**nicht geprüft**); selected: "No support found (wall mounting not checked)" (**Auflager nicht gefunden (Wandmontage nicht geprüft)**) | faint grey | A part whose height is its largest size (side panel, door, post, back) that has no support at all. The app takes it as hung on the wall, which it does not compute. | For a wall cabinet this is expected: check the wall fixing yourself. For a part that should stand, it floats: make it touch what carries it. |

**Warning limit.** A part gets a Warning once it uses 1/γ_M of its long-term strength, where γ_M is the material safety factor:

| Material group | γ_M | Warning from |
|---|---|---|
| Solid wood and wood-based panels | 1.3 | 77 % |
| Stone and glass | 2.0 | 50 % |
| Metal | 1.1 | 91 % |

**Deflection.** The sag is the final one, after years under the load (creep included). It is measured against the free span it lies in:

- between two supports: that span;
- on an overhang: twice the overhang, but at least the span next to it.

More than span/300 is a Warning, more than span/200 is Critical. The "allowed" value in labels and in the summary is that length divided by 300. Spans shorter than four times the board's thickness are not checked for sag. A standing board (a rail on edge) is checked for sag in its own plane only over spans at least as long as it is high.

### Minimum thickness

For a Warning or Critical part, the summary gives the thickness at which it would be OK even with 20 % more load, rounded up to whole millimetres. Its own weight is kept as it is, although a thicker board weighs more. For a lying board the stress falls with the square of the thickness and the sag with its cube. For a standing board the stress and sag in its plane fall with the thickness, and buckling with its cube.

An example the check gives: a 19 mm chipboard shelf, about 800 mm between shelf pins, 300 mm deep, with the default 20 kg. It uses only 39 % of its strength, but its final sag is 18.2 mm against 2.7 mm allowed. It is Critical, with a minimum thickness of 39 mm. The same shelf in birch plywood sags 1.6 mm and is OK.

### Parts without a rating

- **Appliance placeholders**: metal or glass thicker than 30 mm (the oven, sink, dishwasher and cooktop presets). They carry what rests on them and pass their weight on, but get no rating, no colour and no row. Their weight is the Weight field, else 200 kg per m³ of their box.
- **Parts without a known material** weigh nothing (unless you enter a Weight) and are not rated.

Two kinds of part are rated OK without a calculation:

- **A lying board on the floor**: the floor carries it all over.
- **A small block** (both sides in plan shorter than twice its thickness): it passes its load on without bending.

## Contact reports

Some contacts in the model look like supports but carry nothing the app can prove. The check does not count them, computes the boards without them, and reports each such contact once, with both of its parts.

Older notes and the CHANGELOG call this "Auflager nicht nachgewiesen". The app no longer shows those words. Today the count reads "contacts without proof" (**Kontakte ohne Nachweis**), and each report has one of five classes.

### Which contacts are supports

- **The floor**: a part whose bottom is at most 0.5 mm above it.
- **Lying on something**: a part whose bottom lies on the top of another part (their outlines overlap, no air between them, see [Gaps and air](#gaps-and-air)) rests on it. This is always a support.
- **An end face against another part** (a shelf between side panels, a rail between posts) is a support only when something holds that end:
  - a joint between the two parts that holds (next point), or
  - shelf pins on the lying part, against a standing part (a side panel), or
  - a groove: the part reaches more than 1 mm into the other.

  An end face that only touches holds nothing up. The app looks at the ends of lying boards and of rails on edge. Parts thinner than 10 mm (backs) hold no ends.
- **Joints**: every joint type counts as a connection (dado, rabbet, dowel, biscuit, screw, glued …), except butt and mitre. A butt or mitre joint holds only with a fastener entered (screw, nail, angle bracket …). Without one it only presses across its seam.
- **A screw or pocket screw joint with no screw entered** holds in the calculation, but is reported.

### The three kinds

| Kind (text in the report) | When |
|---|---|
| end contact without a joint, the end face only touches (**Stirnkontakt ohne Verbindung, die Stirnseite liegt nur an**) | an end face touches another part and nothing holds it |
| butt joint without fasteners, only presses across the seam (**stumpfer Stoß ohne Verbindungsmittel, leitet nur Druck quer zur Fuge**) | a butt or mitre joint is drawn, with no fastener. Also reported where it is no end contact, such as a front that would hang on a side panel by it. |
| joint of type screw with no screw entered, holds in the calculation (**Verbindung vom Typ Schraube ohne eingetragene Schraube, zählt in der Rechnung als haltend**) | a screw or pocket screw joint without a fastener |

### The five classes

To find out whether a part needs a contact, the app computes the whole piece once more with a screw at each such contact. Nothing in your model changes. A part needs a contact when it is not OK or its load does not reach the floor, and the extra screw would carry it, give it a better rating, or lower its utilisation by at least a tenth. "Carried" means rated OK or Warning, with its load reaching the floor.

| Class | Means | The app suggests |
|---|---|---|
| **load-bearing not proven** (**Tragfähigkeit nicht nachgewiesen**), amber | A part needs this contact, and with a connection there it would be carried: "Regal 3 needs it: without a connection unsupported, with one ok" (**… braucht ihn: ohne Verbindung …, mit Verbindung …**). Also every screw joint with no screw entered: "which screw is not given" (**welche Schraube, ist nicht angegeben**). | The connections that fit by the dimensions: "Recommended, fits the dimensions: …" (**Empfehlung, passt nach Maß: …**). If none fits: "Other options, check the dimensions: …" (**Weitere Möglichkeiten, Maße prüfen: …**). For a screw joint without a screw: "Recommended: screw." (**Empfehlung: Schraube.**) |
| **structural problem** (**statisches Problem**), red | A part needs it, but even with a connection it stays Critical or without support: "… needs it, but even with a connection critical (without: unsupported)" (**… braucht ihn, aber auch mit Verbindung … (ohne: …)**). Also a part without support that a connection there would not help. | "a board below or another load path (check the room)" (**Auflage darunter oder anderer Lastweg (Platz prüfen)**). A screw will not do. |
| **harmless contact** (**unkritischer Kontakt**), grey | Either "both parts are carried without this contact, the load path does not depend on it" (**beide Teile sind ohne diesen Kontakt getragen, der Lastweg hängt nicht daran**), or the part "has a finding of its own or rests on a part with one, a connection here does not change that" (**hat einen eigenen Befund oder liegt auf einem Teil mit Befund, eine Verbindung hier ändert das nicht**). | Nothing for this contact. In the second case, look at the part's own rating. |
| **detachable or moving on purpose** (**bewusst lösbar oder beweglich**), grey | One part moves: "… moves (runner)" (**… ist beweglich (Auszug)**). The app knows this from its hardware or its part role, never from its name: runner (**Auszug**), hinge (**Band**), handle (**Griff**), loose shelf on pins (**Einlegeboden auf Bodenträgern**), part role Drawer box: drawer (**Schubkasten**). Or "both parts move and are not one part" (**beide Teile sind beweglich und gehören nicht zu einem Teil**). | Its fitting: "check the runner: does it carry the part?" (**Auszug prüfen: trägt er das Teil?**), "check the hinge: does it carry the part?" (**Band prüfen: trägt es das Teil?**), shelf pins, or "enter the fitting (runner or hinge) that carries the part" (**Beschlag eintragen (Auszug oder Band), der das Teil trägt**). Always followed by "No screw, bracket or dowel into the fixed part." (**Keine Schraube, kein Winkel, kein Dübel an das feste Teil.**) |
| **class unknown** (**Einstufung unbekannt**), grey | The model cannot tell. One part "hangs on the wall and is not checked" (**hängt an der Wand und wird nicht geprüft**). Or the part "belongs to a moving part (drawer) that hangs on its fitting only, which the statics do not count as a support" (**gehört zu einem beweglichen Teil (…), das nur an seinem Beschlag hängt; den rechnet die Statik nicht als Auflager**). Or both parts move and the model does not tell whether they are one part. | For the moving part: the connections, as for "load-bearing not proven". Otherwise nothing: check it yourself. |

A drawer box and its own front count as one part when both are stored in the same assembly. Their contact is then judged like a fixed one.

### What the suggestions mean

| Suggestion | "Fits" when |
|---|---|
| angle bracket (**Winkel**) | the other part reaches at least 15 mm above or below this one. Always for a butt joint face to face. |
| screw (**Schraube**) | this part is at least 15 mm thick and the other at most 60 mm thick where the screw goes through (an 80 mm screw). Face to face: the thicker part is at least 15 mm. |
| dowels (**Dübel**) | this part is at least 15 mm thick and the other at least 15 mm there. Face to face: both at least 15 mm. |
| shelf pins (**Bodenträger**) | this part lies, the other stands and is at least 15 mm thick there |
| groove (**Nut**) | the other part stands and is at least 15 mm thick there |
| cleat below (**Leiste darunter**) | the other part stands and reaches at least 15 mm below this one |

"Fits" means only that the sizes allow it. Neither its strength nor the room around it is checked. What fits comes first, and among it first what one of the two parts already uses, marked "(already used)" (**(schon verwendet)**): the same fastener or joint type on a joint of either part, or, for shelf pins, pins anywhere in the model. The app changes nothing by itself: add the connection in the joint dialog and the report goes away.

### Reading a report

A report reads "part that needs it – other part: class. kind; why. suggestion". For a shelf lying loose between two side panels the check gives:

> Regal 3 Fachboden – Regal 1 Seite links: load-bearing not proven. end contact without a joint, the end face only touches; Regal 3 Fachboden needs it: without a connection unsupported, with one ok. Recommended, fits the dimensions: angle bracket, screw, dowels, shelf pins, groove, cleat below.

> Regal 3 Fachboden – Regal 1 Seite links: Tragfähigkeit nicht nachgewiesen. Stirnkontakt ohne Verbindung, die Stirnseite liegt nur an; Regal 3 Fachboden braucht ihn: ohne Verbindung ohne Auflager, mit Verbindung ok. Empfehlung, passt nach Maß: Winkel, Schraube, Dübel, Bodenträger, Nut, Leiste darunter.

### Where reports appear

- In the summary, under the part that needs the contact, in the colour of its class. The header counts them by class, worst first: "5 contacts without proof (1 structural problem, 2 load-bearing not proven, 2 harmless contact)". **Issues only** leaves out the harmless ones; they stay in the full list and in the count.
- In the legend's header, with the same count.
- On the 3D label of the part whose end touches (or that has the loose butt joint): "contact: …" with its worst class, harmless excepted.
- On the selected part: an amber tag where the contact is, for every class.
- In what the AI assistant is told.

Screw joints with no screw entered are reported in the summary and to the assistant only, not on the 3D label or as a tag.

## Gaps and air

How far apart two parts may be:

- **Up to 0.5 mm**: they touch. This is rounding.
- **More than 0.5 mm, up to 5 mm**: air. Air carries nothing, unless something explains it (below).
- **More than 5 mm**: apart. Nothing is reported, unless a joint claims to connect them.
- A part may sink up to 5 mm into the part below it and still rest on it. An end may reach up to 25 mm (at most a quarter of its length) into the other part; more than 1 mm counts as a groove.

Two things explain air:

- **Glue**: a glued joint (**Glued**, **Verleimt**) between exactly these two parts fills a gap up to 5 mm (the glue bed).
- **Hardware**: hardware on one of the two parts whose **Bridges gap (mm)** (**Überbrückt Spalt (mm)**) range holds the width.

For resting and end contacts, and for the floor (levelling feet), a range counts only within those 5 mm. Through a joint it counts at any width: a joint between a drawer side and the carcass side across 12.7 mm holds when the runner on one of them has a range such as 12.5–13. A part never rests on something further away than 5 mm.

What you see:

| Message | Where | Means | What to do |
|---|---|---|---|
| "gap 3 mm, glue bed" (**Spalt 3 mm, Kleberbett**) | light tag on the selected part | counted as a support; the glue fills it | nothing |
| "gap 12.7 mm, bridged by hardware" (**Spalt 12,7 mm, vom Beschlag überbrückt**) | light tag on the selected part | counted; the hardware bridges it | check that the range is right |
| "Air 4 mm to … – no support" (**Luft 4 mm zu … – kein Auflager**); tag "air 4 mm" (**Luft 4 mm**) | grey note in the summary; dark dashed tag on the selected part | not counted; the part is computed without it, so it may end up without support or overloaded. The rating already shows this. | close the gap, or enter the glue or the hardware range if something real fills it |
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

## The self-check

Each run checks its own load balance (in German notes: the *Notbremse*). Everything that goes in (own weight, payload, placed loads) has to come out: on the floor, lost in loops, or stuck in parts without a way down (without support, or not checked).

- When more than 0.5 kg does not reach the floor, the legend says "Unsure: 12.5 of 340 kg do not reach the floor". The summary adds the split: "… – 4.0 kg not counted in loops (parts carrying each other), 8.5 kg in parts without support. The numbers of these parts do not hold." (**… kg in Kreisen nicht gezählt (Teile tragen sich gegenseitig), … kg in Teilen ohne Auflager. Die Zahlen dieser Teile tragen nicht.**) The assistant is told as well.
- A wall cabinet drawn without any support is "not checked", so its weight never reaches the floor: with one in the model, the balance always says unsure.
- **Loops.** The app computes from the top down. Where parts carry each other (overlapping parts, frames), it has to break the loop somewhere, and load sent to a part already computed is lost. Such parts are marked **unsure** (**unsicher**), with one of these notes:
  - "unsure: hands 3.2 kg in a loop to …, not counted there" (**unsicher: gibt … kg im Kreis an …, dort nicht gezählt**)
  - "unsure: 3.2 kg from … are missing here (loop)" (**unsicher: … kg von … fehlen hier (Kreis)**)
  - "unsure: carries load from 2 part(s) above (e.g. …) that miss 3.2 kg from loops together" (**unsicher: bekommt Last von … Teil(en) darüber (u. a. …), denen zusammen … kg aus Kreisen fehlen**)
- **Two runs.** The check is made twice, breaking each loop the other way round. A part whose rating differs, or whose utilisation differs by one percentage point or more, or whose load differs by at least 0.5 kg and at least 2 %, is marked "unsure: depends on how a loop is broken – the other way 112 %, load 6.3 kg different" (**unsicher: hängt davon ab, wie ein Kreis aufgebrochen wird – andersherum … %, Last … kg anders**). The counts in the header come from the first run.

The same model gives the same numbers whatever order its parts were drawn in.

What to do with "unsure": do not trust that part's numbers. Find the parts that carry each other, make clear in the model who carries whom (remove overlaps, add the joint that is really there), or calculate it by hand.

The rules in detail are in the developer sheet [Self-check of the structural check](../dev/model/statics-self-check.md).

## How it is computed

### Lying and standing

Each part is taken as it stands in the room, after rotation. Its thickness is its smallest size.

- **Lying**: its thickness is vertical. Shelves, bottoms, tops, worktops.
- **Standing**: its thickness is horizontal. Side panels, backs, doors, posts, rails on edge. A standing part whose height is also its largest size is checked for buckling too.

### Which way the load goes

The app works from the top down: a part is computed once everything that rests on it is done. Its reactions are handed to the parts it rests on, at the real spots: at the shelf pins or along the end of a shelf, along the bottom edge of a cabinet side on a worktop, along a cladding's nail strip. The floor takes what arrives at the bottom.

Supports are described in [Which contacts are supports](#which-contacts-are-supports) and [Gaps and air](#gaps-and-air). Shelf pins carry a shelf at two points per end, 37 mm in from the front and back edges (a quarter of the depth on shallow shelves). Supports only push: a part that would lift off a support leaves it.

### Joints

A joint that holds replaces the contact of its two parts and carries load between them. Which part carries which follows from what stands on what:

- A part **stands** when it is on the floor, or rests steadily on parts that stand. Its joints with the parts it rests on now also hold it down. Its other joints only brace it.
- A part that does not stand **hangs on its joints**: on the standing parts it is joined to, else on the parts that hang nearer to them, also from below. So a cladding nailed to a frame of battens hangs on the frame and carries nothing for it.
- A standing panel whose centre is not over what it stands on (a side panel on a rail at its front edge) is carried by its joints to steadily standing parts.
- A joint first pushes like a contact over the area where the two parts meet. Only where a part would otherwise tip or come off does its row of fasteners also pull, and where it would swing (a bracket, a shelf screwed at one end only) that row also holds the angle.
- Every joint that holds braces a standing panel against buckling.

### Loads

- **Own weight**: volume × density (cutouts in lying boards taken off), or the Weight field.
- **Payload**: the part's own Payload field, else the legend's payload per shelf on every lying part whose top is free. A top at least half covered by parts resting on it gets none. The payload is spread over the free part of the top.
- **Placed loads** (Place load) on lying boards.
- **What rests on it**, at its real outline.

A lying board that rests on another lying board over at least 80 % of its area (stone on a carrier board) bends together with it; each takes its share by stiffness.

### Permanent load and materials

Every load is taken as permanent (EN 1995-1-1, service class 1: indoors, heated). So the strength is reduced by k_mod, and the stiffness by 1 + k_def, which gives the final sag after creep. Example: chipboard, 11 N/mm² × 0.3 = 3.3 N/mm² long-term strength; its E of 1600 N/mm² becomes 1600 / 3.25 ≈ 490 N/mm².

| Material | Bending strength f_m,k (N/mm²) | E (N/mm²) | k_mod / k_def | Source of the strength |
|---|---|---|---|---|
| Beech (Buche) | 35 | 14000 | 0.6 / 0.6 | EN 338 D35 |
| Oak (Eiche) | 30 | 12000 | 0.6 / 0.6 | EN 338 D30 |
| Spruce (Fichte) | 24 | 11000 | 0.6 / 0.6 | EN 338 C24 |
| Birch (Birke) | 35 | 15000 | 0.6 / 0.6 | EN 338 D35, assumed |
| Pine (Kiefer) | 24 | 12000 | 0.6 / 0.6 | EN 338 C24 |
| MDF, lacquered MDF | 20 | 2200 | 0.2 / 2.25 | EN 622-5, 12–19 mm |
| Chipboard (Spanplatte) | 11 | 1600 | 0.3 / 2.25 | EN 312 P2, 13–20 mm |
| HDF | 23 | 2700 | 0.3 / 2.25 | EN 622-5, 4–6 mm |
| Birch plywood (Multiplex Birke) | 40 | 10000 | 0.6 / 0.8 | Handbook of Finnish Plywood, along the face grain, 15–21 mm |
| OSB | 20 | 3500 | 0.4 / 1.5 | EN 300 OSB/3, major axis |
| Oak or beech veneer plywood | 30 | 9000 / 10000 | 0.6 / 0.8 | EN 636 F30, assumed |
| HPL compact | 80 | 9000 | 0.6 / 0.8 (assumed) | EN 438-4 |
| Float glass | 45 | 70000 | 0.25 / 0 | EN 572-1; k_mod from DIN 18008-1 |
| Toughened glass (ESG) | 120 | 70000 | 1 / 0 | EN 12150-1 |
| Aluminium, steel | 150, 235 (yield) | 70000, 210000 | 1 / 0 | EN 755-2 6060 T66, EN 10025-2 S235 |
| Slate, granite, marble, ceramic | 40, 15, 10, 45 | 20000, 50000, 30000, 70000 | 1 / 0 | EN 12372 (stone scatters widely), EN ISO 10545-4 |

The solid-wood E values are mean values along the grain for clear wood (DIN 68364). Strengths are characteristic values (what 95 % of real boards reach), not laboratory means. A project material gets the k_mod and k_def of its category: solid wood 0.6 / 0.6, panels 0.3 / 2.25, stone, glass and metal 1 / 0. The materials panel has no field for them.

### The calculation of one board

Each board is a two-dimensional finite-element model on a grid of rectangles. The grid has lines at the board's edges and at the edges of its supports, loads and cutouts. Elements are about 20 mm or a 24th of the longest side, whichever is larger, coarsened until a lying board has at most about 240 and a standing board about 300.

- **A lying board** is a thin plate bending under its loads (Kirchhoff plate, no shear deformation). A round hole counts as the square around it.
- **A standing board** is computed in its own plane (plane stress), with elements that bend correctly even on a coarse grid, so a rail on edge between posts gets beam stresses.
- **Buckling**: a standing panel whose height is its largest size is also checked for Euler buckling under all the load it carries, pinned at both ends of its longest stretch without a joint. A stretch shorter than two thicknesses counts as braced.
- **Contact**: supports only push. The app repeats the solution up to 24 times, letting go of supports that pull and taking up those the board sinks into. If no state settles, the board has no solution and is rated "No adequate support".
- **Utilisation**: the largest principal stress against the strength for tension or compression. In a lying board both are the bending strength. Solid wood with a grain direction set uses the quadratic interaction of stress along the grain, across it and in shear (Norris). Across the grain it has E/30 and a strength of f/60 (in a standing board, 0.12 of its compressive strength for compression); its shear strength is f/6 and its shear modulus E/16.
- **Deflection** as described under [Ratings](#ratings). A lying board narrower than four times its thickness (a 40 × 60 timber) is a beam: only its bending along its length counts.

The unit tests check the plate model against textbook plate and beam results, and the plane-stress model against a column and a rail on edge worked out by beam theory.

### Caching and speed

Each board's solution is kept in memory, keyed on everything it depends on (size, material, supports, the loads coming in …), up to 600 solutions. A change re-solves only the boards it reaches. A whole run is made twice (see [The self-check](#the-self-check)), and once more when there are contacts to classify.

Speed after a change was not timed for this page. The developer sheet on the self-check gives about 0.3 s for a run from scratch and about 0.23 s after a change of the payload, for the project measured there. The check runs while you type into the payload field, on the same thread as the interface.

## Limits

Read every result with these in mind. A missing warning is not proof.

- **No safety factor on the loads.** 100 % means it breaks under permanent load at the characteristic strength. The material factor only sets where the Warning starts. The 20 % margin is only in the minimum thickness.
- **Joints and fasteners have no strength.** Any joint that holds carries whatever load comes. The load capacities in the hardware catalogue (shelf pins, runners) are not compared with anything.
- **Shelf pins**: always two per end at fixed places, whatever quantity you enter.
- **Drawer runners carry nothing themselves.** A drawer box hangs on its joints; a runner only explains a gap.
- **Wall mounting** is not computed. Parts with no support are "not checked", and their weight shows as not reaching the floor.
- **Tipping of the whole piece and racking** (bracing of the carcass) are not checked. A standing panel is taken as held in its plane by the carcass.
- **Loads across a standing board** (a door pulling on its hinges, someone leaning on a side) are not computed; only buckling is.
- **Dynamic loads**: no impact, no one sitting or standing on a worktop.
- **Payload on every lying part** with a free top: also battens and rails lying flat and a hob placeholder, not only shelves. Loads and warnings come out too high there.
- **Rigid supports**: every board is solved on supports that do not give, so how a load splits between two carriers is an estimate.
- **Thick plates**: no shear deformation.
- **Frames and loops** (posts, beams, rails carrying each other): the result is an approximation; see [The self-check](#the-self-check).
- **Shapes**: parts turned by other than 90° steps are computed as their bounding box. Cutouts count only in lying boards; cutouts in standing panels are not in the model. Cutouts and placed loads count only on boards turned in 90° steps whose face is horizontal.
- **Direction of the material**: solid wood without a grain direction is computed as strong in every direction as along the grain; set the grain direction. Panels, plywood included, have the same strength in every direction (birch plywood: its value along the face grain).
- **Hard limits**: 0.5 mm, 5 mm, 1 mm and 25 mm decide touching, air and grooves. A part moved by a fraction of a millimetre can change its rating.
- **Climate**: indoors and heated only (service class 1).

The defects known in the check, with their state, are listed under "Load simulation" in [Known defects](../known-defects.md).

## Where this lives in the code

Paths are relative to `src/renderer/src/`.

| What | Where |
|---|---|
| Load path, supports, end contacts, joints, gaps (`gapExplainer`), contact classes (`withContacts`), two runs and load balance (`simulateStatics`) | `services/static-sim.ts` |
| The model of one board: plate, plane stress, buckling, deflection limits, joint modes | `services/static-fe.ts` |
| Plate and plane-stress elements, grid, band solver, contact iteration | `utils/fe/plate.ts`, `utils/fe/planeStress.ts`, `utils/fe/grid.ts`, `utils/fe/band.ts`, `utils/fe/contact.ts` |
| Ratings, minimum thickness, colour scale | `services/static-calc.ts` |
| Sentences of the contact reports | `services/contactText.ts`, with the words in `i18n/en.json` and `i18n/de.json` (keys `sim.*`, `hardware.bridges*`) |
| Strengths, stiffnesses, k_mod / k_def (`permanentMaterial`), γ_M | `data/materials.ts` |
| Gap ranges (`bridgingHardware`, `bridgesOf`), shelf pins and moving parts (`hasShelfPins`, `carriesHardware`) | `data/hardware.ts` |
| Which parts and joints are checked (`staticInputs`) | `utils/activeParts.ts` |
| One shared run, legend settings | `store/useStaticStore.ts` |
| Colours, labels, markers, placed loads | `components/overlays/StaticOverlay3D.tsx`, `components/overlays/staticFieldGeometry.ts` |
| Legend | `components/overlays/StaticLegend.tsx` |
| Weight, Payload and Placed loads in the properties card | `components/overlays/BoardLoadField.tsx` |
| Static summary | `components/panels/StaticSummaryPanel.tsx` |
| Bridges gap field | `components/panels/HardwarePanel.tsx` |
| What the AI assistant is told | `services/chat.ts` |

The tests are in the repository root under `tests/unit/` (`sim-*.test.mjs`, `statics-selfcheck.test.mjs`, `calc-static.test.mjs`) and `tests/e2e/29-static-heatmap.spec.ts`.
