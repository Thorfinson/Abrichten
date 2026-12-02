# Abrichten

Desktop application for planning furniture, shelving, and kitchen projects in wood and stone. Combines a full-screen 3D canvas with glass-card overlays, context-aware shortcuts, and AI-assisted sketch analysis.

What it is for, and what it is not: [docs/intent.md](docs/intent.md).

**Try it in the browser:** [thorfinson.github.io/Abrichten](https://thorfinson.github.io/Abrichten/), or open the example kitchen with its decisions directly: [thorfinson.github.io/Abrichten/?example=example-kitchen](https://thorfinson.github.io/Abrichten/?example=example-kitchen). The page keeps nothing; see [Web page](#web-page).

![Abrichten — 3D view of the example project, an L-shaped timber-frame kitchen with a slate top and a ceramic sink; the properties card shows the selected beam](docs/images/screenshot.png)

*(regenerate with `npm run build && npm run screenshot projects/example-kitchen/example-kitchen.abrichten.json 3d "Hob side wall beam, top"`; the arguments are `[project.abrichten.json] [quad|3d] [board name]`, and without a file the bundled sample project is used)*

## Features

- **Modelling**: boards with material, grain, edge banding and rectangular or round cut-outs on one 3D canvas with front, side, top and 3D views; joints and fasteners between any two boards; nested assemblies, with design variants kept as unticked assemblies.
- **A realistic look**: the 3D view can show the piece as it will look — materials with their grain and finish, light and shadow, the room as a room — and save a picture of it, which says that it is a view only.
- **Structural check**: loads followed from board to board down to the floor, each board solved as a finite-element plate or panel, results painted on the boards, and every contact that is no proven support reported ([guide](docs/user/statics.md)).
- **Workshop output**: part numbers on every part ("Herd 2"), cutting list, bar cut plan, sheet nesting, 32 mm boring list, shop drawings and cost; CSV, DXF and SVG export, and printing.
- **Assembly workspace (Montage)**: assembly steps with their fixings and a printable instruction, on the same model, without touching the design.
- **Hardware**: Blum, Grass and Hettich catalogue; drawer and hinge calculators that act on the model.
- **AI assistant**: reads the plan through the app's own checks, researches on the web where the model can, explains a finding with the numbers its check used, looks at pictures of the model, and proposes changes and entries, each of which you accept or discard; a piece from a sketch or a description is such a proposal. It is never the source of a result. It works with your own key at Anthropic, OpenRouter, Google or OpenAI, or at an OpenAI-compatible endpoint of your own. The key is kept in the system's key store, and every answer says what it cost.
- German and English.

The full list is in [docs/user/features.md](docs/user/features.md).

## Requirements

- **Node.js** >= 22.12 (Electron 45 and Vite 7; `engines` in `package.json`), >= 22.18 for `npm run test:unit`, which imports TypeScript directly
- **npm** >= 9 — `npm install` also downloads the Electron binary (postinstall); after `--ignore-scripts` run `npx install-electron`

## Installation & Dev

```bash
git clone <repo-url>
cd abrichten
npm install

# optional: AI assistant config for `npm run dev` (builds take the key from Settings)
cp .env.example .env   # then add your OpenRouter API key

# development (hot-reload, Electron window opens automatically)
npm run dev

# production build
npm run build

# the built app, with a project file to open (optional)
npm start -- path/to/Musterregal.abrichten.json
```

`npm run dev` starts a Vite dev server on `localhost:5173` and opens the Electron window. `npm start` runs the built app; a project file named after `--` (or on any command line that starts the app, such as a start script or a file association) is opened at startup through the same guarded open as "Open" ([decision 0221](docs/decisions-log/0221-the-app-opens-the-file-it-is-started-with.md)).

## Web page

The app is also shown as a web page, at [thorfinson.github.io/Abrichten](https://thorfinson.github.io/Abrichten/): the window part of the same build, served as plain files. The page runs in the browser only and keeps nothing: nothing is stored in the browser, and what you do there ends with the tab unless you save it as a file. It opens the example project with the decisions behind it ("Open the example", or the link `?example=example-kitchen`), and it says what only the desktop app does: work on a file on your disk, read and write the entries beside a project, keep the assistant's key and conversation between starts, the scripts ([decision 0240](docs/decisions-log/0240-the-web-page-keeps-nothing-and-one-workflow-publishes-it.md)). It opens in the language its address names, `?lang=de` or `?lang=en` (also beside the example: `?example=example-kitchen&lang=de`), else in your browser's; the settings change it for the tab ([decision 0426](docs/decisions-log/0426-the-page-opens-in-the-language-its-address-or-the-browser-names-the-examples-log-is-published-in-both.md)).

The page asks nothing outside its own folder until you enter a key of your own for the assistant. From then on what you type, the parts of the project the assistant asks for and the pictures it is shown go to the provider you chose (Anthropic, OpenRouter, Google or OpenAI), directly from the page, and the page says so in its band. The key is held for the open tab only, in a worker of the page, and a reload asks for it again; this project runs no server. The page's policy lets it reach the hosts of those four providers and no other ([decisions 0347](docs/decisions-log/0347-the-assistant-is-on-the-web-page-with-a-persons-own-key-and-the-page-says-what-leaves-it.md), [0367](docs/decisions-log/0367-google-and-openai-are-behind-the-seam-in-the-chat-completions-format-and-on-the-web-page.md)).

A project of your own goes through the page whole. "Open" takes a project file or a bundle: the project's folder as one zip file, `<name>.abrichten.zip`, with the project file, its entries and the files attached to them. In a project of your own you write entries and attach files; they live in the tab until you save, and "Save" then downloads the bundle. The desktop app unpacks a bundle into a folder and writes one with "Save as bundle" ([decisions 0354](docs/decisions-log/0354-a-project-is-a-folder-and-the-same-folder-as-one-zip-file-is-its-bundle.md), [0356](docs/decisions-log/0356-on-the-web-page-a-project-of-ones-own-has-its-entries-written-into-the-tab-and-save-hands-over-the-bundle.md)). The example's own entries stay read only.

```bash
npm run build                    # the same build as for the desktop app
node scripts/build-pages.mjs     # the folder to publish: out/pages (the built page, marked, and the example)
```

One workflow publishes that folder to GitHub Pages on every push to `main`: [.github/workflows/pages.yml](.github/workflows/pages.yml). It is deliberately the only automation in this repository: it runs the quick checks, builds and deploys, and nothing more. For it to deploy, the repository's Pages source has to be "GitHub Actions" (Settings, Pages). The example comes from `node scripts/publish-example.mjs <project folder>`, which writes `projects/example-kitchen/` without provenance, with its decisions log in German and in English, and reports what a person should read before it is committed ([projects/README.md](projects/README.md)).

## Testing

```bash
npm run build && npm test   # E2E (Playwright), against the build
npm run test:unit           # unit tests
npm run verify              # all checks in order; there is no CI, a change is checked locally
```

Details, including what is not covered and how the tests stay portable to Windows, are in [docs/dev/testing.md](docs/dev/testing.md).

## Documentation

Everything else is in [docs/](docs/README.md): [features](docs/user/features.md), [keyboard shortcuts](docs/user/shortcuts.md), [settings](docs/user/settings.md), [architecture](docs/dev/architecture.md), [specs](docs/specs/README.md) and [known defects](docs/known-defects.md).

## License

MIT — see [LICENSE](LICENSE)
