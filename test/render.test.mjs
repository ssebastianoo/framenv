import { test } from "node:test";
import assert from "node:assert/strict";
import { expandComponents, fillTemplate, renderPage } from "../dist/render.js";
import { buildPrompt, splitArgs } from "../dist/agent.js";

const lib = {
  button: '<button class="btn {{class}}">{{label | Go}}</button>',
  card: '<div class="card"><h2>{{title}}</h2><slot></slot></div>',
  loop: "<x-loop />",
};
const load = (n) => lib[n];

test("self-closing component with attributes and fallback", () => {
  assert.equal(expandComponents('<x-button label="Save" />', load), '<!--x:button--><button class="btn ">Save</button><!--/x:button-->');
  assert.equal(expandComponents("<x-button></x-button>", load), '<!--x:button--><button class="btn ">Go</button><!--/x:button-->');
});

test("children go into the slot and nested components expand", () => {
  const out = expandComponents('<x-card title="Hi"><p>a</p><x-button label=\'B\' class="w-full"/></x-card>', load);
  assert.equal(
    out,
    '<!--x:card--><div class="card"><h2>Hi</h2><p>a</p><!--x:button--><button class="btn w-full">B</button><!--/x:button--></div><!--/x:card-->'
  );
});

test("nested same-name components close correctly", () => {
  const out = expandComponents('<x-card title="1"><x-card title="2">in</x-card>after</x-card>', load);
  assert.match(out, /<h2>1<\/h2><!--x:card--><div class="card"><h2>2<\/h2>in<\/div><!--\/x:card-->after/);
});

test("unknown components render a visible placeholder; recursion is bounded", () => {
  assert.match(expandComponents("<x-nope />", load), /Unknown component &lt;x-nope&gt;/);
  assert.ok(expandComponents("<x-loop />", load).length > 0);
});

test("attribute values with > and quotes", () => {
  assert.equal(fillTemplate("{{a}}|{{b}}", [{ name: "a", value: "1 > 0" }, { name: "b", value: "it's" }], ""), "1 > 0|it's");
  assert.match(expandComponents('<x-button label="a > b" />', load), />a > b</);
});

test("renderPage wraps fragments and injects into existing heads", () => {
  const frag = renderPage("<p>hi</p>", load, { version: "1" });
  assert.match(frag, /^<!doctype html><html lang="en"><head>.*tailwind\.js.*<\/head><body><p>hi<\/p><\/body><\/html>$/s);
  const full = renderPage('<!doctype html><html><head><title>t</title></head><body></body></html>', load, { version: "1", theme: "@theme{--color-x:red}" });
  assert.match(full, /<head><meta charset="utf-8">.*--color-x:red.*<title>t<\/title>/s);
});

test("renderPage sets data-framenv-theme early and maps dark: to it", () => {
  const page = renderPage("<p>hi</p>", load, { version: "1" });
  assert.match(page, /@custom-variant dark \(&:where\(\[data-framenv-theme=dark\]/);
  assert.match(page, /__framenvTheme.*setAttribute\("data-framenv-theme",t\)/s);
  assert.ok(page.indexOf("data-framenv-theme\",t") < page.indexOf("client.js"));
});

test("splitArgs and prompt", () => {
  assert.deepEqual(splitArgs(`aider --message "{prompt}" --x 'a b'`), ["aider", "--message", "{prompt}", "--x", "a b"]);
  const p = buildPrompt(
    { message: "Make it blue", screen: "home/", device: { name: "iPhone", width: 402, height: 874 }, element: { selector: "main > a", html: "<a>x</a>", components: ["button"] } },
    "framenv"
  );
  assert.match(p, /Current screen: framenv\/home\/index\.html/);
  assert.match(p, /component <x-button> \(framenv\/components\/button\.html\)/);
  assert.match(p, /Instruction:\nMake it blue$/);
});

test("sketch prompts point the agent at the drawing", () => {
  const fresh = buildPrompt(
    { message: "", device: { name: "iPhone", width: 402, height: 874 }, sketch: { file: ".framenv/sketches/a.png", mode: "new", route: "settings/" } },
    "framenv"
  );
  assert.match(fresh, /\.framenv\/sketches\/a\.png/);
  assert.match(fresh, /Create the screen at framenv\/settings\/index\.html/);
  assert.match(fresh, /Instruction:\nBuild this screen from the sketch\.$/);
  const over = buildPrompt({ message: "Bigger", screen: "home/", sketch: { file: "s.png", mode: "over" } }, "framenv");
  assert.match(over, /drew over a screenshot of the current screen: s\.png/);
  assert.match(over, /Current screen: framenv\/home\/index\.html/);
  assert.match(over, /Instruction:\nBigger$/);
});

test("pasted images are listed in the prompt", () => {
  const one = buildPrompt({ message: "Match this", images: [".framenv/attachments/paste-1.png"] }, "framenv");
  assert.match(one, /attached an image to this message/);
  assert.match(one, /- \.framenv\/attachments\/paste-1\.png/);
  assert.match(one, /Instruction:\nMatch this$/);
  const two = buildPrompt({ message: "", images: ["a.png", "b.jpg"] }, "framenv");
  assert.match(two, /attached 2 images/);
  assert.match(two, /Instruction:\nUse the attached images\.$/);
  assert.doesNotMatch(buildPrompt({ message: "x" }, "framenv"), /attached/);
});

test("normalizeRoute only accepts plain new routes", async () => {
  const { normalizeRoute } = await import("../dist/server.js");
  assert.equal(normalizeRoute("Settings"), "settings/");
  assert.equal(normalizeRoute("/account/billing/"), "account/billing/");
  assert.equal(normalizeRoute("../etc"), "");
  assert.equal(normalizeRoute("components"), "");
  assert.equal(normalizeRoute("a b"), "");
  assert.equal(normalizeRoute(""), "");
});

test("agent choices are checked against the discovered models", async () => {
  const { AgentRunner } = await import("../dist/agent.js");
  const agents = [
    { id: "claude", kind: "claude", label: "Claude Code", models: [{ id: "", label: "Default", efforts: ["low", "high"] }, { id: "opus", label: "Opus", efforts: ["low", "high"] }] },
    { id: "codex", kind: "codex", label: "Codex", models: [{ id: "", label: "Default", efforts: [] }] },
  ];
  const r = new AgentRunner({ agents, cwd: ".", protoRel: "framenv" }, () => {});
  const plain = ({ info, ...c }) => c;
  assert.deepEqual(plain(r.resolve(undefined)), { agent: "claude", model: "", effort: "" });
  assert.deepEqual(plain(r.resolve({ agent: "claude", model: "opus", effort: "high" })), { agent: "claude", model: "opus", effort: "high" });
  assert.throws(() => r.resolve({ agent: "claude", model: "--dangerous" }), /Unknown model/);
  assert.throws(() => r.resolve({ agent: "codex", effort: "high" }), /does not support/);
  // A provider that was renamed or removed must not fall back to another account.
  assert.throws(() => r.resolve({ agent: "claude:Gone" }), /Gone is no longer/);
});

test("codex models come from its local cache, listed ones only", async () => {
  const { codexModels } = await import("../dist/agent.js");
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "framenv-codex-"));
  writeFileSync(
    join(dir, "models_cache.json"),
    JSON.stringify({
      models: [
        { slug: "b", display_name: "B", visibility: "list", priority: 2, supported_reasoning_levels: [{ effort: "low" }], default_reasoning_level: "low" },
        { slug: "hidden", visibility: "hide", priority: 0 },
        { slug: "a", display_name: "A", visibility: "list", priority: 1, supported_reasoning_levels: [{ effort: "high" }, { effort: "bad value" }] },
      ],
    })
  );
  assert.deepEqual(codexModels(dir).map((m) => m.id), ["", "a", "b"]);
  assert.deepEqual(codexModels(dir)[1].efforts, ["high"]);
  assert.deepEqual(codexModels(join(dir, "missing")).map((m) => m.id), [""]);
});

test("agy models are parsed from `agy models` output", async () => {
  const { parseAgyModels } = await import("../dist/agent.js");
  const out = [
    "Fetching available models...",
    "gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)",
    "gemini-4-hydrogen-xhigh\tGemini 4 Hydrogen (XHigh)",
    "bad slug\tX",
    "gemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)",
    "gemini-3.1-pro\tGemini 3.1 Pro",
    "some-model-high\tSome Model Turbo",
  ].join("\n");
  assert.deepEqual(parseAgyModels(out).map((m) => [m.id, m.label, m.efforts]), [
    ["gemini-4-hydrogen", "Gemini 4 Hydrogen", ["low", "high", "xhigh"]],
    ["gemini-3.1-pro", "Gemini 3.1 Pro", []],
    ["some-model-high", "Some Model Turbo", []],
  ]);
});

test("agy stream-json becomes text and tool events, and the conversation is resumed", async () => {
  const { AgentRunner } = await import("../dist/agent.js");
  const events = [];
  const agents = [{ id: "agy", kind: "agy", label: "Antigravity", models: [{ id: "", label: "Default", efforts: [] }] }];
  const r = new AgentRunner({ agents, cwd: "/w", protoRel: "framenv" }, (e) => events.push(e));
  r.runningKind = "agy";
  const lines = [
    { event: "init", conversation_id: "abc", init: { cwd: "/w" } },
    { event: "step_update", step_update: { step_index: 2, state: "ACTIVE", step_type: "tool", tool_name: "write_file", tool_info: { parameters: { Path: "/w/framenv/index.html" } } } },
    { event: "step_update", step_update: { step_index: 2, state: "DONE", step_type: "tool", tool_name: "write_file" } },
    { event: "step_update", step_update: { step_index: 3, state: "ACTIVE", step_type: "agent_response", text_delta: "Hel" } },
    { event: "step_update", step_update: { step_index: 3, state: "DONE", step_type: "agent_response", text_delta: "lo\n" } },
    { event: "result", result: { status: "ERROR", error: "boom" } },
  ];
  for (const l of lines) r.handleLine(JSON.stringify(l));
  assert.deepEqual(events.map((e) => [e.kind, e.text]), [["tool", "write_file framenv/index.html"], ["text", "Hello"], ["error", "boom"]]);
  const { args } = r.command("do it", r.resolve({ agent: "agy" }));
  assert.deepEqual(args.slice(-3), ["--conversation", "abc", "--print=do it"]);
  agents[0].models.push({ id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", efforts: ["low", "high"] });
  const withLevel = r.command("x", r.resolve({ agent: "agy", model: "gemini-4-hydrogen", effort: "high" })).args;
  assert.equal(withLevel[withLevel.indexOf("--model") + 1], "gemini-4-hydrogen");
  assert.equal(withLevel[withLevel.indexOf("--effort") + 1], "high");
  const bare = r.command("x", r.resolve({ agent: "agy", model: "gemini-4-hydrogen" })).args;
  assert.ok(!bare.includes("--effort"));
});

test("agy Default takes only the levels every model has", async () => {
  const { agyDefaultEfforts } = await import("../dist/agent.js");
  const m = (id, efforts) => ({ id, label: id, efforts });
  assert.deepEqual(agyDefaultEfforts([m("a", ["low", "medium", "high", "xhigh"]), m("b", ["low", "high", "max"]), m("c", [])]), ["low", "high"]);
  assert.deepEqual(agyDefaultEfforts([m("c", [])]), []);
});

test("agy run failures: one error, a dead conversation is dropped, unfinished text is kept", async () => {
  const { AgentRunner } = await import("../dist/agent.js");
  const events = [];
  const agents = [{ id: "agy", kind: "agy", label: "Antigravity", models: [{ id: "", label: "Default", efforts: [] }] }];
  const r = new AgentRunner({ agents, cwd: "/w", protoRel: "framenv" }, (e) => events.push(e));
  r.runningKind = "agy";
  r.sessionId = "gone";
  r.handleLine(JSON.stringify({ event: "result", result: { conversation_id: "", status: "ERROR", error: "conversation gone not found" } }));
  assert.equal(r.sessionId, null);
  assert.equal(r.errorShown, true);

  // An error after real work keeps the conversation, and text from a step that never finished is shown.
  events.length = 0;
  r.agyWorked = false;
  r.sessionId = "live";
  r.handleLine(JSON.stringify({ event: "step_update", step_update: { step_index: 1, state: "ACTIVE", step_type: "agent_response", text_delta: "Half a rep" } }));
  r.handleLine(JSON.stringify({ event: "result", result: { status: "ERROR", error: "quota" } }));
  assert.equal(r.sessionId, "live");
  assert.deepEqual(events.map((e) => [e.kind, e.text]), [["text", "Half a rep"], ["error", "quota"]]);
});

test("discoverAgents puts the preferred agent first and accepts antigravity for agy", async () => {
  const { discoverAgents } = await import("../dist/agent.js");
  assert.equal(discoverAgents("agy").agents[0].id, "agy");
  assert.equal(discoverAgents("antigravity").agents[0].id, "agy");
  assert.equal(discoverAgents("codex").agents[0].id, "codex");
  assert.equal(discoverAgents("claude").agents[0].id, "claude");
  const custom = discoverAgents("aider --message {prompt}");
  assert.equal(custom.agents[0].id, "custom");
  assert.equal(custom.command, "aider --message {prompt}");
  assert.deepEqual(discoverAgents("none").agents, []);
});
