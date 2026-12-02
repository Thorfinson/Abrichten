# For sessions that work in this repository

Read [docs/intent.md](docs/intent.md) first. It says what Abrichten is for, and what it is not.

There are two kinds of work here. Each has its own decisions log, and neither log takes the other's decisions.

| You work on | Start with | Decisions |
|---|---|---|
| **The app**: code, tests, documentation | [docs/README.md](docs/README.md), then [architecture](docs/dev/architecture.md), [specs](docs/specs/README.md) and [known defects](docs/known-defects.md) | [docs/decisions-log/](docs/decisions-log/README.md): one record per decision. A record is never edited; a new record supersedes it |
| **A project** planned with the app: a piece of furniture someone builds | [projects/](projects/README.md)`<name>/`: the project file `*.abrichten.json`, the entries file `*.abrichten.entwurf.json` beside it, and `decisions-log.md`, which is generated from the entries | The project's entries file ([format](docs/dev/design-module-format.md)). A decision is replaced by superseding it; the old one stays in the log |

## Rules for both

- **A person decides.** Record a decision only as the person gave it, with their wording and their name as the source. What you suggest is an entry with the status "proposed". An entry written through a script says so, whoever it names as the writer, until the person confirms it in the window; a script cannot confirm it. Where the person accepts in their own words outside the window, a script may enter that acceptance (`acceptByWord`) only with their name, the day and their words verbatim; it then reads "accepted on the word of …, not read in the window", never as confirmed ([decision 0444](docs/decisions-log/0444-a-persons-word-given-outside-the-window-is-entered-by-a-script-as-its-own-state-never-as-a-confirmation.md)).
- **Change a project only through the app:** the window, `scripts/edit-project.mjs` or `scripts/edit-design.mjs`. Never write the JSON by hand; the scripts run the app's rules and its guarded save.
- **A fact has one place.** Before you add a note, a copy or a tool, check whether it creates a second place for something that has one.
- **Projects are private.** `projects/` is not in git, except an example published on purpose: `projects/example-kitchen/`, which only `scripts/publish-example.mjs` writes. Nothing from a project goes into code, tests, documentation or commit messages: no part names, ids, sizes, room data or names of people. Tests use invented data.

## Rules for work on the app

- **Checks before you finish:** `npm run verify:quick` (typecheck, unit tests, privacy scan), `npm run build`, then only the end-to-end spec files that cover your change ([testing](docs/dev/testing.md)). One test run at a time. The one workflow in `.github/` publishes the web page and is no substitute for these.
- **Nothing on the screen:** tests run headless, and the Electron tests use the hidden-window switch.
- **Every rule in one place,** with a test that guards it. A new field goes through validation, the load report and the [file format page](docs/dev/file-format.md).
- **Why, not only what:** a change that fixes a rule others will rely on gets a record in the [decisions log](docs/decisions-log/README.md) and a line in the [CHANGELOG](CHANGELOG.md).
