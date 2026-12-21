# Contributing to Ultimate3x3GUI

Thanks for taking the time to contribute. Bug reports, protocol fixes, UI improvements, and QOXTesting enhancements are all welcome.

## Development Setup

Make sure you have [Node.js](https://nodejs.org/en) (v18+) installed. Fork the repository, clone it locally, install dependencies, and start the dev server:

```bash
npm install
npm run dev
```

`npm run dev` launches Vite with hot reload alongside Electron. Before opening a pull request, run `npm run build` to verify that the production renderer bundle compiles cleanly without warnings or errors.

## Project Layout

The Electron main process lives in `electron/`, covering IPC and window lifecycle (`main.js`, `preload.js`), engine process management (`engineManager.js`), concurrent match execution and statistics (`matchRunner.js`, `matchStats.js`), and automated GitHub compilation (`qoxBuilder.js`).

The React frontend lives in `src/`, with application state in `src/App.jsx`, UI panels in `src/components/`, U3P parsing and formatting in `src/protocol/`, and theme styling in `src/styles/app.css`. The bundled `DemoU3P` engine is located in `demo-engine/demo-u3p-engine.js` and is useful for quick local testing without an external binary.

## Guidelines

Any protocol or engine-handling changes must strictly follow the [Ultimate 3x3 Protocol (U3P v1.0)](https://github.com/CoderTheSheriff/u3p) specification. Keep evaluation scores normalized to X's perspective, validate moves atomically so illegal moves never corrupt board state, and avoid adding non-standard engine options or placeholder output.

When editing UI components, verify that everything renders cleanly in both light and dark themes and does not break keyboard shortcuts or side-panel scrolling. If you modify `electron/qoxBuilder.js` or `electron/matchRunner.js`, keep cross-platform compatibility (Windows, Linux, macOS) in mind and make sure temporary build files and child processes are cleaned up on stop, error, and exit.

## Reporting Issues and Submitting PRs

When reporting a GUI bug, please use the [Bug Report](https://github.com/official-quantumox/Ultimate3x3GUI/issues/new?assignees=&labels=&template=BUG-REPORT.yml) form and include your OS, Node.js version, clear reproduction steps, and any relevant lines from the raw U3P Console, QOXTesting build log, or UTTTN position. Checking open issues first helps avoid duplicates.

For pull requests, keep each branch focused on a single fix or feature, write clear commit messages, and link any related issue in the PR description. Briefly explain what changed and how you tested it, and include screenshots of both light and dark themes if your change touches the UI.
