# Ultimate3x3GUI

Desktop GUI for engines using the [Ultimate 3x3 Protocol (U3P v1.0)](https://github.com/CoderTheSheriff/u3p), built with Electron and React.

## Features

### Playing and Analysis

Connect one or two U3P engines, or use the bundled `DemoU3P` 3x3 engine, for Human vs Human, Human vs Engine, Engine vs Engine, and analysis modes. The workspace includes light and dark themes, clocks, an evaluation bar, a move scrubber, a position editor with UTTTN copy/load, and a raw U3P console.

Search output shows depth, nodes, NPS, hash usage, and MultiPV lines from X's perspective. Hovering over a move in a PV line previews the resulting board state, and stepping through moves restores the evaluation, hint, and search info recorded at each ply.

### UT3G and Shortcuts

Games can be saved to and loaded from `.ut3g` files with editable tags (`Event`, `Site`, `Date`, `Round`, `X`, `O`, `XElo`, `OElo`, `Result`) and per-move or end-of-game `{ comments }`. Press `Esc` to view the keyboard shortcuts.

### QOXTesting

QOXTesting runs automated engine matches with concurrency, opening books (`.utttn`, `.ut3g`, or move lists), STC (`10+0.1`) and LTC (`60+0.6`) presets, and configurable adjudication rules. It supports testing local binaries or automatically cloning and compiling a GitHub branch against `master` of [QuantumOX](https://github.com/official-quantumox/QuantumOX/tree/master) using `make profile-build ARCH=native` (with CMake and G++/Clang++ fallbacks on Windows, Linux, and macOS), cleaning up temporary build files automatically when a run finishes or stops.

Matches track SPRT presets (Non-Regression, Gainer, or custom bounds), LLR, BayesElo/Elo difference with error margins, LOS, pentanomial stats, live charts, and optional `.ut3g` game streaming. Power-save blocking and sleep/resume clock compensation keep long runs active if the PC sleeps.

## How to Run

Install [Node.js](https://nodejs.org/en) (v18+). For GitHub branch compilation in QOXTesting, `git`, `make` (or `cmake`), and `g++` or `clang++` must be on your `PATH`.

Install dependencies and launch:

```bash
npm install
npm start
```

For development with hot reload:

```bash
npm run dev
```

To try the app without an external engine, select **Game -> Load Demo Engine** from the top menu.

## License

Ultimate3x3GUI is free, and distributed under the [**GNU General Public License version 3**](https://github.com/official-quantumox/Ultimate3x3GUI/blob/master/LICENSE) (GPLv3). Basically, you are free to do almost anything you want with the program, including sharing it with friends, hosting it on your website, selling it (by itself or as part of a larger package), or using it as the base for your own project.

The only real requirement is that whenever you distribute Ultimate3x3GUI, you MUST include the license and the full source code (or a link to where the source code is) used to build the binary you are sharing. Any changes you make to the source code also have to be released under GPLv3.
