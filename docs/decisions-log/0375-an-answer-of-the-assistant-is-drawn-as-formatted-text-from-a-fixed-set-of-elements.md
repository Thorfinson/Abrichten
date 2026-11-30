# 0375. An answer of the assistant is drawn as formatted text, by the app, from a fixed set of elements

- **Status:** Accepted, 2026-11-30. Supersedes in part [0345](0345-the-assistant-talks-to-a-provider-through-one-seam-and-the-key-is-held-where-the-window-cannot-take-it.md): an answer is no longer shown as its raw characters. That nothing a provider returns becomes markup or a script stays.
- **Code:** `assistant/answerText.ts` (`parseAnswer`), `components/ai/AnswerText.tsx`, `components/ai/Answer.tsx`, `components/ai/ChatPanel.tsx` (`MessageBubble`), `components/ai/ExternalLink.tsx`, `assistant/links.ts` (`safeHref`)
- **Guard:** `tests/unit/answer-text.test.mjs`, `tests/unit/answer-text-drawn.test.mjs`, `tests/e2e/310-assistant-formatted-answer.spec.ts`, `tests/e2e/285-assistant-conversation.spec.ts`

## Context

Decision 0345 says that what a provider returns is text and never becomes markup, and the conversation was built to the letter of it: an answer stood in the conversation as the characters it came in.

A provider writes its answers in Markdown. In the first conversation with a real provider the answer had headings as `## …`, strong words between `**`, numbered and nested lists, inline code and a table as rows of `|` with its `|---|` row, and the conversation showed every one of those characters. The table could not be read as a table.

The purpose of the rule does not need the raw characters. It needs that nothing in an answer can become an element, an attribute or a script of the page. That holds when the app builds the formatting itself.

## Decision

- **An answer is drawn as formatted text.** What is read from it:

  | In the answer | Drawn as |
  |---|---|
  | `#` to `######` and words | a heading, in three steps: 4 to 6 marks look like 3 |
  | lines of text | a paragraph, its line breaks kept |
  | `**words**`, `__words__` | strong |
  | `*words*`, `_words_` | emphasis |
  | `` `code` `` | code within the line |
  | a fence of three or more backticks or tildes | a block of code, to the fence that closes it or to the end |
  | lines that begin with `-`, `*`, `+` or a number and `.` or `)` | a bullet list or a numbered list from that number; lines set in under an item are the item's, lists in lists too |
  | a row that begins with `\|`, the row of `---` under it with as many columns, and the rows after it | a table; `:` in the rule row sets a column to a side |
  | lines that begin with `>` | a quote, with whatever stands in it |
  | `---`, `***`, `___` on a line of their own | a rule |
  | `[words](address)`, a bare http or https address | a link |
  | `![words](address)` | a link to the picture; the picture is never loaded |

- **The app builds the elements; the answer names none.** The answer is read into pieces of a fixed set of kinds (`parseAnswer`), and each kind is drawn as the element the component names for it (`AnswerText`). The answer is never put into the page as markup: no `dangerouslySetInnerHTML`, no `innerHTML`, in any component of the assistant. A tag, an attribute or a script written into an answer is no kind of that set, so `<script>…</script>`, `<img onerror=…>` and `<a href="javascript:…">` are shown as their characters, inside a heading, a cell or a list as well.
- **A link goes through the one link component** (`ExternalLink`, `safeHref`): http and https only, opened outside the page, with no way back and no referrer. With any other address the whole of `[words](address)` stays as written, so the person sees the address that was not made a link.
- **A picture is its link.** The page asks no host for it. The page's policy would refuse the picture anyway; a broken image in the conversation says less than the link.
- **Where a number could change, the reading is stricter than a Markdown reader's.** A mark of emphasis counts only at the edge of a word. `600*400*18` and `count_parts` stay as written, where the usual rule would drop two stars and set `400` in italics. A wrong size is worse than a word that is not set strong ([intent](../intent.md): a wrong OK is worse than a missing feature).
- **Everything else stays the text it is:** HTML and its entities, struck-through text, footnotes, task boxes, links by reference, a heading underlined with `===`, code set in by four spaces, a table whose rows do not begin with `|`. A backslash before a mark makes it the character (`1\.`, `\*`).
- **While an answer is being written, only finished markup is drawn, and nothing drawn is taken back.**
  - A line that may yet become a heading, a rule, an item or the first row of a table is text until it is one.
  - Within a line, everything from the first mark that is not closed yet is text: an unclosed `**`, a backtick, a `[`, an address still being written. A mark at the very end is decided with the next character.
  - A table is drawn when its rule row is whole. Its rows are then rows, the one being written too.
  - An open fence is code from its first line on. It can only stay code: a fence that is never closed runs to the end.
  - When the answer ends or is stopped it is read whole. What was drawn stays, and what stayed open is the text it is.

  The rule is checkable: the blocks and the finished marks read from a beginning of a text are, in their order, the beginning of those read from any longer one. `answer-text.test.mjs` holds it for every length of a long answer and for seeded random texts. In the window every element drawn stays where it is; a row of a table stands with all its cells from its first character on, and a mark that closes in one of them is drawn inside it.
- **Sizes and colours are the window's** ([0297](0297-one-type-scale-one-label-and-text-that-reads.md)): text and headings in the answer's own size, 14 px, a heading told apart by its weight; code and tables in the body step, 12 px; the chrome's colours. A table or a block of code wider than the conversation scrolls sideways in its own box.
- **What the person typed stays plain.**
- **What is drawn is a view.** The conversation kept between starts, the conversation saved into the project as a text file and what goes back to the provider hold the answer's own text.
- **The code is the app's own, and loads when an answer is first shown.** The set is small and the rule strict; a Markdown library reads far more than the set, HTML among it, and would have to be held back by settings. If that part of the build cannot be loaded, or an answer cannot be read, the answer is shown as the text it is.
- **Not changed:** the proposal card, the sources of an answer and the notes about its tools. None of them shows an answer's text. A source's title and passage come from the web and stay text ([0365](0365-what-the-web-or-a-file-says-is-data-and-a-proposal-says-when-its-answer-read-the-web.md)).

## Consequences

- An answer reads as it was meant: a table is a table.
- Text selected in an answer and copied is the formatted text without its marks. The marks are in the saved conversation.
- Some things a Markdown reader would format stay text, as listed above. Where a provider writes such a thing often, it is added to the set here, with its test.
- While an answer is written, the marks of what is not finished are visible for a moment: `**` until its partner comes, a table's first row until the rule row under it is whole.
- `tests/e2e/285-assistant-conversation.spec.ts` compared an answer that holds a fenced block with its raw characters; it now reads the block as code. Its case with markup and a script in an answer passes unchanged.
- A unit test can draw a component now: `tests/unit/tsx-loader.mjs` loads files with JSX for a test.
