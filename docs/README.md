# Documentation

Start with the part for what you want to do.

First of all: [What Abrichten is for](intent.md). Every other page serves it, and where a page disagrees with it, that page is corrected.

## Using the app

- [Features](user/features.md): what the app does, area by area.
- [Structural check](user/statics.md): what the colours, ratings and contact reports mean, and what to do about them.
- [Keyboard shortcuts](user/shortcuts.md)
- [Settings](user/settings.md): language, input device, AI assistant, `.env` for development.

## Changing the code

- [Architecture](dev/architecture.md): how the code is laid out, and the one place where each rule is kept.
- [File format](dev/file-format.md): the `*.abrichten.json` project file, its fields and IDs, and what loading checks.
- [Design module format](dev/design-module-format.md): the optional entries file beside the project file (decisions, requirements and their reasons), and the script that writes it.
- [Testing](dev/testing.md): how to run the tests, what they cover, guard tests, Windows paths.
- [Hand check cases](dev/check-cases.md): the format of a hand calculation as a check case, and the command that runs a file of them against a project.
- [Trust map](dev/trust-map.md): each function of the app with its light, tests and known limits, generated for a code version.
- [Model sheets](dev/model/README.md): one sheet per rule whose correctness is not obvious from the code.
- [Decisions log](decisions-log/README.md): why the app behaves as it does, one record per decision. A record is never edited; a new one supersedes it.

## Planning work

- [Specs](specs/README.md): what the app should learn next, one spec per feature, with a suggested order.
- [Backlog](specs/backlog.md): ideas that are not specs yet.
- [Known defects](known-defects.md): what is wrong or not to be trusted in the app's output today.

## Elsewhere in the repo

- [CHANGELOG.md](../CHANGELOG.md): what changed, with links to the decisions and pages behind it.

## Where new documents go

| You are writing | Put it in |
|---|---|
| How to use a feature | `user/` |
| How the code works | `dev/` |
| A rule the code keeps whose correctness is not obvious | a new sheet in `dev/model/` |
| Why the app does something one way and not another | a new record in `decisions-log/` |
| Something the app should do but does not | `specs/` (a numbered spec with acceptance criteria) or `specs/backlog.md` |
| Something the app does wrong | `known-defects.md` |
| An image used by a page | `images/` |

`images/screenshot.png` is generated: `npm run build && npm run screenshot [project.abrichten.json] [quad|3d] [board name]`.
