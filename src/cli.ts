import { existsSync, mkdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { spawn } from "node:child_process";
import { TEMPLATES, TEXT, VERSION } from "./assets.generated.js";
import { ProtoServer } from "./server.js";
import { discoverAgents, splitArgs } from "./agent.js";
import { listServers, register, stopServer } from "./registry.js";

const HELP = `framenv ${VERSION}: prototype server for coding agents

Usage
  framenv [dir]              Serve the prototype folder (default: ./framenv)
  framenv init [dir]         Create a starter prototype folder and install the agent skill
  framenv skill [--global]   Install the agent skill (.claude/skills and .agents/skills)
  framenv kill [port]        Stop framenv servers left running in the background

Options
  -p, --port <n>        Port (default 4321, the next free one is used if taken)
  --host <host>         Interface to bind (default 127.0.0.1)
  -a, --agent <agent>   Default agent: claude | codex | agy (or antigravity) | none | a command such as "aider --message {prompt}"
                        (default: claude if installed, else codex, else agy). Installed agents and their
                        models can be switched from the chat bar.
  --agent-args <args>   Extra arguments for claude/codex/agy, e.g. "--max-turns 20"
                        More accounts (e.g. a second Claude config folder) are set from the gear in the
                        agent selector and saved in .framenv/config.json or ~/.framenv/config.json.
  -o, --open            Open the browser
  -v, --version         Print the version
  -h, --help            Show this help
`;

interface Args {
  command: "serve" | "init" | "skill" | "kill";
  dir?: string;
  port: number;
  host: string;
  agent?: string;
  agentArgs?: string;
  open: boolean;
  global: boolean;
}

function parseArgs(argv: string[]): Args {
  const a: Args = { command: "serve", port: Number(process.env.PORT) || 4321, host: "127.0.0.1", open: false, global: false };
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) fail(`Missing value for ${arg}`);
      return v;
    };
    switch (arg) {
      case "-p":
      case "--port":
        a.port = Number(next());
        if (!Number.isInteger(a.port) || a.port < 0 || a.port > 65535) fail("Invalid port");
        break;
      case "--host":
        a.host = next();
        break;
      case "-a":
      case "--agent":
        a.agent = next();
        break;
      case "--agent-args":
        a.agentArgs = next();
        break;
      case "-o":
      case "--open":
        a.open = true;
        break;
      case "-g":
      case "--global":
        a.global = true;
        break;
      case "-v":
      case "--version":
        console.log(VERSION);
        process.exit(0);
      case "-h":
      case "--help":
        console.log(HELP);
        process.exit(0);
      default:
        if (arg.startsWith("-")) fail(`Unknown option ${arg}`);
        positional.push(arg);
    }
  }
  if (positional[0] === "init" || positional[0] === "skill" || positional[0] === "kill") a.command = positional.shift() as Args["command"];
  a.dir = positional[0];
  return a;
}

function fail(msg: string): never {
  console.error(`framenv: ${msg}\n\n${HELP}`);
  process.exit(1);
}

function write(path: string, content: string, force = false): boolean {
  if (existsSync(path) && !force) return false;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  return true;
}

function installSkill(global: boolean): void {
  const base = global ? (process.env.HOME ?? process.env.USERPROFILE ?? ".") : process.cwd();
  for (const dir of [".claude/skills", ".agents/skills"]) {
    const p = join(base, dir, "framenv", "SKILL.md");
    write(p, TEXT["SKILL.md"], true);
    console.log(`  skill  ${global ? p : relative(process.cwd(), p)}`);
    removeOldSkill(join(base, dir, "prototype"), global);
  }
}

/** Older versions installed the skill as `prototype`. Removes that copy when framenv wrote it. */
function removeOldSkill(folder: string, global: boolean): void {
  const file = join(folder, "SKILL.md");
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return;
  }
  if (!/^---\s*\nname: prototype\s*\n/.test(text) || !text.includes("framenv")) return;
  rmSync(file, { force: true });
  try {
    rmdirSync(folder); // only when nothing else is in it
  } catch {}
  console.log(`  remove ${global ? file : relative(process.cwd(), file)} (old name)`);
}

function init(dirArg: string | undefined, thenServe = false): void {
  const root = resolve(dirArg ?? "framenv");
  console.log(`${thenServe ? `${relative(process.cwd(), root) || root} does not exist. ` : ""}Creating prototype in ${relative(process.cwd(), root) || "."}`);
  for (const [rel, content] of Object.entries(TEMPLATES)) {
    if (!rel.startsWith("framenv/")) continue;
    const p = join(root, rel.slice("framenv/".length));
    console.log(`  ${write(p, content) ? "create" : "exists"} ${relative(process.cwd(), p)}`);
  }
  installSkill(false);
  if (!thenServe) console.log(`\nStart it with: npx framenv${dirArg ? " " + dirArg : ""}`);
}

function openBrowser(url: string): void {
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

async function serve(a: Args): Promise<void> {
  const root = resolve(a.dir ?? "framenv");
  if (!existsSync(root)) init(a.dir, true);
  const preferred = a.agent ?? process.env.FRAMENV_AGENT;
  const { agents, command, ready } = discoverAgents(preferred);
  // The agent works from the folder that contains the prototype folder (usually the project root).
  const cwd = dirname(root);
  const server = new ProtoServer({
    root,
    port: a.port,
    host: a.host,
    agent: { agents, command, extraArgs: a.agentArgs ? splitArgs(a.agentArgs) : [], cwd, protoRel: relative(cwd, root) },
    providers: preferred !== "none",
    agentsReady: ready,
  });
  const port = await server.listen();
  const unregister = register({ pid: process.pid, port, host: a.host, root, startedAt: Date.now() });
  process.on("exit", unregister);
  const url = `http://${a.host === "0.0.0.0" || a.host === "::" ? "localhost" : a.host}:${port}/`;
  console.log(`\n  framenv ${VERSION}`);
  console.log(`  ➜ ${url}`);
  console.log(`  serving ${relative(process.cwd(), root) || "."} · agents: ${server.agents.map((x) => x.label).join(", ") || "none"}\n`);
  if (a.open) openBrowser(url);
  const shutdown = () => {
    server.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

async function kill(portArg: string | undefined): Promise<void> {
  let port: number | undefined;
  if (portArg !== undefined) {
    port = Number(portArg);
    if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`Invalid port ${portArg}`);
  }
  const servers = listServers().filter((s) => s.pid !== process.pid && (port === undefined || s.port === port));
  if (!servers.length) {
    console.log(port === undefined ? "No framenv servers are running." : `No framenv server is running on port ${port}.`);
    return;
  }
  let failed = 0;
  for (const s of servers) {
    const ok = await stopServer(s);
    if (!ok) failed++;
    console.log(`  ${ok ? "stopped" : "failed "} port ${s.port} (pid ${s.pid}) ${relative(process.cwd(), s.root) || s.root}`);
  }
  if (failed) {
    console.error(`\nframenv: could not stop ${failed} server${failed > 1 ? "s" : ""}. Stop ${failed > 1 ? "them" : "it"} manually with \`kill -9 <pid>\`.`);
    process.exit(1);
  }
}

const args = parseArgs(process.argv.slice(2));
if (args.command === "init") init(args.dir);
else if (args.command === "skill") installSkill(args.global);
else if (args.command === "kill") await kill(args.dir);
else await serve(args);
