<img src="assets/logo.svg" alt="" width="72" height="72">

# framenv

[![npm version](https://img.shields.io/npm/v/framenv)](https://www.npmjs.com/package/framenv)
[![npm downloads](https://img.shields.io/npm/dm/framenv)](https://www.npmjs.com/package/framenv)
[![license](https://img.shields.io/npm/l/framenv)](LICENSE)

A prototype server for coding agents. Your agent writes plain HTML screens in a `framenv/` folder, outside the app code. framenv serves them with Tailwind, components and live reload, shows every screen side by side in MacBook, iPhone and Samsung frames, and adds a chat bar that sends your instructions back to the agent.

```
npx framenv init     # starter framenv/ folder + agent skill
npx framenv          # serve it at http://127.0.0.1:4321/
```

`bunx framenv` works the same way. The package is on npm: [npmjs.com/package/framenv](https://www.npmjs.com/package/framenv). It has no runtime dependencies. Tailwind v4 and the Inter font ship inside it, so everything works offline.

## Folder structure

```
framenv/
  home/index.html          one folder per screen
  login/index.html
  checkout/index.html
  components/button.html   one file per component, used as <x-button>
  theme.css                optional Tailwind v4 @theme tokens
```

Every HTML file gets Tailwind, a base reset, the Inter font and the live reload script injected into its `<head>`, so a screen can be just its body markup.

## Components

`components/card.html`:

```html
<div class="rounded-2xl p-6 shadow {{class}}">
  <h2 class="font-semibold">{{title | Untitled}}</h2>
  <slot></slot>
</div>
```

Use it in a screen as `<x-card title="Plan">…</x-card>` or `<x-card />`. Attributes fill `{{name}}` (with an optional `| fallback`), and children go into `<slot></slot>`. Components can use other components.

## Gallery

- **Move around:** scroll or swipe with two fingers to pan, drag the background, or hold Space and drag. Arrow keys pan too (Shift for bigger steps). The canvas has no edges; Shift+1 jumps back to the screens.
- **Zoom:** pinch, Ctrl/⌘ + scroll, ⌘ + `+`/`-`, or the slider. ⌘ + `0` resets.
- **Devices:** pick frames from the Devices menu, or add your own width and height with "Add custom size…". Custom sizes are saved in the browser.
- **View:** show or hide the components section (hidden by default) and switch between same-height and true relative frame sizes.
- **Export:** the Export button at the top right saves screens as PNG images (one per route and device, at 1×–3×, optionally full page height) or as self-contained HTML pages (one per route, with the compiled CSS, font and images inlined). Routes and devices start from what the canvas shows. Several files are saved as one .zip.
- **Copy prompt for your app:** the copy button next to Export builds a prompt for the agent that works on your real app. It lists the prototype files to bring over and asks for the same design built with the app's own code. Screens, components and the theme edited since framenv started are picked by default, and the badge counts them.
- **Light and dark:** the button at the top right switches the gallery and the previews. Screens follow it through Tailwind's `dark:` variant (a `data-framenv-theme` attribute on `<html>`). Screens that use `dark:` classes also get the native dark color scheme for form controls and scrollbars.

## Chat bar

The bar at the bottom of the gallery sends an instruction to your agent along with:

- the current screen and device frame (click a frame to choose them)
- the selected element's selector, HTML and the component it comes from (use the picker button, then click an element in any frame)
- images you paste into the bar (up to 5, PNG, JPEG, GIF or WebP): a screenshot, a mockup or inspiration. They are saved in `.framenv/attachments/` next to the `framenv/` folder (the newest 40 are kept) and the agent is told to open them. Codex also gets them through `--image`.

The agent edits the files in `framenv/` and the frames reload by themselves.

When the prototype is new (only the blank starter screen) and the folder around it looks like an app (`package.json`, `pubspec.yaml`, `Cargo.toml`, `src/` and so on), a "Start from your app" card above the bar offers a prompt that has the agent recreate the app's screens in `framenv/`.

### Drawing

You can also show the agent what you want by drawing it:

- **New screen from a drawing:** right-click the canvas background. Pick a device and a route (e.g. `settings` for `framenv/settings/index.html`), sketch the layout with boxes, arrows, text and scribbles, and click **Create screen**.
- **Draw over a screen:** right-click a frame and choose **Draw over…**. The sketch pad opens on a screenshot of that frame; mark what should change (circle it, cross it out, add boxes and notes) and click **Send changes**.

The pad has a pen, rectangle, ellipse, arrow, text and eraser (shortcuts P, R, O, A, T, E), colors, three line widths, undo/redo (⌘Z / ⇧⌘Z) and an optional note. The drawing is saved as a PNG in `.framenv/sketches/` next to the `framenv/` folder (the newest 20 are kept) and the agent is told to open it. Codex also gets it through `--image`. Everything runs locally: the server spawns the agent in the folder that contains `framenv/`.

Pick the agent, model and reasoning level from the selector in the bar. It lists every installed agent: Claude Code (Default, Opus, Sonnet, Haiku, Fable, passed as `--model` and `--effort`), Codex (the models in its local cache, passed as `--model` and `model_reasoning_effort`), and Antigravity (the models from `agy models`, passed as `--model` and `--effort`; agy lists each reasoning level as its own model, so framenv groups them). "Default" leaves the agent's own setting alone. Use **+** to start a new conversation. Switching to a different agent also starts one.

| `--agent` | What runs |
| --- | --- |
| `claude` (default if installed) | `claude -p … --output-format stream-json --permission-mode acceptEdits`. The conversation continues until you start a new chat. |
| `codex` | `codex exec --json --full-auto …`. Each instruction starts a fresh run. |
| `agy` | Antigravity: `agy --output-format stream-json --mode accept-edits --print=…`. The conversation continues with `--conversation` until you start a new chat. |
| `"cmd … {prompt}"` | Any CLI, listed first in the selector. `{prompt}` is replaced with the full prompt (it is appended if missing). Its stdout is shown as text. |
| `none` | Gallery only. |

`--agent` sets which agent is selected by default. `--agent antigravity` is the same as `--agent agy`.
Pass extra flags with `--agent-args "--max-turns 20"`.

### Providers: more accounts

Use the gear at the bottom of the agent list to add a provider: another Claude Code or Codex account, kept in its own config folder. For example, a "Work" provider with `~/.claude-work` runs `claude` with `CLAUDE_CONFIG_DIR=~/.claude-work`, and Codex providers get `CODEX_HOME`. Sign in to the account once from a terminal with `CLAUDE_CONFIG_DIR=~/.claude-work claude` or `CODEX_HOME=~/.codex-work codex login`. Providers show up in the selector next to the default agents, marked with their first letter.

The first time you add one, framenv asks where to save it:

| Scope | File |
| --- | --- |
| This project | `.framenv/config.json` next to the `framenv/` folder |
| Global | `~/.framenv/config.json` (`%USERPROFILE%\.framenv\config.json` on Windows) |

framenv reads the project file first and falls back to the global one only when the project has none. The file is reread on every page load and message, so you or your agent can edit it by hand while the server runs:

```json
{
  "providers": [
    { "name": "Work", "agent": "claude", "configDir": "~/.claude-work" },
    { "name": "Side", "agent": "codex", "configDir": "~/.codex-side" }
  ]
}
```

`agent` is `claude` or `codex`. Antigravity has no setting for another config folder, so it can't be added as a provider. `configDir` accepts `~`, and relative paths resolve against the project (or the home folder for the global file). The project file holds personal paths, so you may want to add `.framenv/` to `.gitignore`.

## CLI

```
framenv [dir]              Serve the prototype folder (default ./framenv)
framenv init [dir]         Create a starter prototype and install the skill
framenv skill [--global]   Install the skill into .claude/skills and .agents/skills
framenv kill [port]        Stop servers left running in the background (all, or the one on [port])

-p, --port <n>       default 4321 (the next free port is used if it is taken)
--host <host>        default 127.0.0.1
-a, --agent <agent>  claude | codex | agy | none | "<command> {prompt}"
--agent-args <args>  extra args for claude/codex/agy
-o, --open           open the browser
```

If an agent started the server in the background and it is still running, `framenv kill` stops it. Pass a port to stop only that one.

## The skill

`skill/SKILL.md` tells the agent to build prototypes as HTML in `framenv/`, to treat Tailwind and components as already available, and to start the server with `npx framenv`. `framenv init` and `framenv skill` copy it into the project.

## Development

```
npm install
npm run build      # embeds assets, compiles TypeScript to dist/
npm test
npm run build:bin  # standalone binary with Bun (bin/framenv), for machines without Node
```

`scripts/gen-assets.mjs` embeds Tailwind, the font, the UI files in `ui/`, the skill and the templates into one generated module. That lets the npm build and the Bun binary share the same code, without reading any files at runtime.

## Security

The server binds to 127.0.0.1, rejects requests whose `Host` is not local (to block DNS rebinding), and the chat endpoints require a per-session token that is embedded in the gallery page. Other websites therefore cannot trigger your agent.
