import { createContext, forwardRef, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAppApi } from "@kirocrew/app-sdk";
import { CircleCheck, CircleHelp, Clock, Eye, Flame, Ghost, Hourglass, Info, Moon, Play, Siren, Skull, Sprout, TriangleAlert } from "lucide-react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
// src/api.ts
var API_BASE = "/apps/sexton-vigil/api";
var ApiError = class extends Error {
	status;
	errors;
	constructor(message, status, errors = []) {
		super(message);
		this.status = status;
		this.errors = errors;
	}
};
async function readError(err) {
	const e = err;
	let errors = [];
	let message = "The Writer could not answer.";
	if (typeof e?.body === "string") try {
		const parsed = JSON.parse(e.body);
		if (Array.isArray(parsed.errors)) errors = parsed.errors.map(String);
		if (typeof parsed.error === "string") message = parsed.error;
	} catch {}
	return new ApiError(errors[0] ?? message, typeof e?.status === "number" ? e.status : 0, errors);
}
function createApi(transport) {
	async function call(path, init) {
		let res;
		try {
			res = await transport.raw(`${API_BASE}${path}`, init);
		} catch (err) {
			throw await readError(err);
		}
		if (!res.ok) {
			const body = await res.text().catch(() => "");
			throw await readError({
				status: res.status,
				body
			});
		}
		return await res.json();
	}
	const json = (method, body) => ({
		method,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body)
	});
	return {
		state: () => call("/state"),
		saveConfig: (update) => call("/config", json("PUT", update)),
		requestRounds: () => call("/rounds/request", json("POST", {})),
		replay: (slug) => call(`/replay/${encodeURIComponent(slug)}`),
		keepQuiet: (changeId, reason, expiresAt) => call("/waiver", json("POST", {
			changeId,
			reason,
			expiresAt
		})),
		stopQuiet: (id) => call(`/waiver/${encodeURIComponent(id)}`, json("DELETE", {})),
		fool: () => call("/fool", json("POST", {})),
		runReplay: (slug) => call(`/replay/${encodeURIComponent(slug)}/run`, json("POST", {})),
		replayRun: (slug, runId) => call(`/replay/${encodeURIComponent(slug)}/run/${encodeURIComponent(runId)}`),
		askJudgeForReplay: (slug, runId) => call(`/replay/${encodeURIComponent(slug)}/run/${encodeURIComponent(runId)}/judge`, json("POST", {})),
		roundBrief: (roundId) => call(`/round/${encodeURIComponent(roundId)}/brief`)
	};
}
// src/host.ts
function useTransport() {
	return useAppApi();
}
// src/logic/time.ts
function formatTime(iso, timeZone) {
	if (!iso) return "time unknown";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "time unknown";
	try {
		return new Intl.DateTimeFormat("en-GB", {
			timeZone,
			day: "numeric",
			month: "short",
			hour: "2-digit",
			minute: "2-digit",
			hour12: false,
			timeZoneName: "short"
		}).format(date);
	} catch {
		return date.toISOString().slice(0, 16).replace("T", " ") + " UTC";
	}
}
function formatDate(iso, _timeZone) {
	const timeZone = "UTC";
	if (!iso) return "a date that is unknown";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "a date that is unknown";
	try {
		return new Intl.DateTimeFormat("en-GB", {
			timeZone,
			day: "numeric",
			month: "long",
			year: "numeric"
		}).format(date);
	} catch {
		return date.toISOString().slice(0, 10);
	}
}
function formatAge(ms) {
	if (!Number.isFinite(ms) || ms < 0) return "a moment";
	const minutes = Math.floor(ms / 6e4);
	if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
	const hours = Math.floor(minutes / 60);
	if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"}`;
	const days = Math.floor(hours / 24);
	return `${days} day${days === 1 ? "" : "s"}`;
}
function localNight(at, timeZone) {
	try {
		const parts = new Intl.DateTimeFormat("en-CA", {
			timeZone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit"
		}).formatToParts(at);
		const get = (t) => parts.find((p) => p.type === t)?.value ?? "";
		return `${get("year")}-${get("month")}-${get("day")}`;
	} catch {
		return at.toISOString().slice(0, 10);
	}
}
function localHour(at, timeZone) {
	try {
		const value = new Intl.DateTimeFormat("en-GB", {
			timeZone,
			hour: "2-digit",
			hour12: false
		}).format(at);
		return Number(value) % 24;
	} catch {
		return at.getUTCHours();
	}
}
function previousNight(night) {
	const d = /* @__PURE__ */ new Date(`${night}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() - 1);
	return d.toISOString().slice(0, 10);
}
var COMPLETE = /* @__PURE__ */ new Set(["complete", "late-complete"]);
function nightRows(history, now, timeZone, hour, count = 14) {
	if (!history.length) return [];
	const byNight = /* @__PURE__ */ new Map();
	for (const round of history) {
		const list = byNight.get(round.night) ?? [];
		list.push(round);
		byNight.set(round.night, list);
	}
	const first = [...byNight.keys()].sort()[0];
	const rows = [];
	let night = localNight(now, timeZone);
	while (rows.length < count && night >= first) {
		const rounds = byNight.get(night) ?? [];
		if (!(night === localNight(now, timeZone) && localHour(now, timeZone) < hour && rounds.length === 0)) rows.push({
			night,
			rounds,
			missed: rounds.length === 0
		});
		night = previousNight(night);
	}
	return rows;
}
function staleNotice(history, now) {
	const done = history.filter((r) => r.status && COMPLETE.has(r.status) && r.endedAt).map((r) => Date.parse(r.endedAt)).filter(Number.isFinite);
	if (!history.length) return null;
	if (!done.length) return "No round has completed yet.";
	const age = now.getTime() - Math.max(...done);
	if (age <= 936e5) return null;
	return `Last rounds: ${formatAge(age)} ago. The machine may have been asleep.`;
}
// src/logic/run-state.ts
var RUN_LABEL = "Run tonight's rounds now";
function runView(input) {
	if (input.running) return {
		label: "Rounds running",
		disabled: true,
		status: `Rounds are running. They started at ${formatTime(input.running.startedAt, input.timeZone)}.`
	};
	if (input.busy) return {
		label: "Asking for the rounds",
		disabled: true,
		status: "Asking the gateway to start the rounds."
	};
	if (input.requested && !input.demo) {
		const reason = typeof input.requested === "object" ? input.requested.reason : null;
		if (reason) return {
			label: RUN_LABEL,
			disabled: false,
			status: `The rounds were asked for. ${reason} Press again to try now.`
		};
		return {
			label: "Rounds requested",
			disabled: true,
			status: "The rounds were asked for and will start in a moment."
		};
	}
	return {
		label: RUN_LABEL,
		disabled: false,
		status: input.demo ? "Demo data. Pressing it replays a seeded round." : null
	};
}
var PALETTE_CSS = `.sv-root{${Object.entries({
	bg: "#0f0d1a",
	bg2: "#141127",
	panel: "#17142a",
	panel2: "#1d1a33",
	line: "#2a2644",
	line2: "#3a3560",
	text: "#eeebf7",
	muted: "#a19cba",
	faint: "#8a85a6",
	accent: "#f2c46b",
	accentInk: "#1a1206",
	focus: "#e8a30c",
	moon: "#f2a030",
	marker: "#f6e7c1",
	silhouette: "#08060f",
	skyTop: "#0e0b1a",
	skyMid: "#241339",
	alive: "#8fe3d0",
	restless: "#e69f00",
	haunted: "#56b4e9",
	dead: "#bfb8ad",
	possessed: "#cc79a7",
	error: "#ff8a80"
}).map(([k, v]) => `--sv-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${v};`).join("")}}`;
// src/styles.ts
var STYLES = `
.sv-root{box-sizing:border-box;width:100%;max-width:1120px;margin:0 auto;padding:24px 24px 48px;color:var(--sv-text);background:var(--sv-bg);font:14px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;min-width:0;overflow-x:hidden}
.sv-root *,.sv-root *::before,.sv-root *::after{box-sizing:border-box}
.sv-root :focus-visible{outline:2px solid var(--sv-focus);outline-offset:2px;border-radius:4px}
.sv-root a{color:var(--sv-marker);text-underline-offset:2px}
.sv-root code,.sv-mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}
.sv-hero{position:relative;overflow:hidden;border:1px solid var(--sv-line);border-radius:12px;padding:20px 24px;margin-bottom:16px;background:linear-gradient(180deg,var(--sv-sky-top),var(--sv-sky-mid))}
.sv-hero-row{display:flex;gap:16px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;position:relative}
.sv-moon{position:absolute;right:-60px;top:-130px;width:220px;height:220px;border-radius:50%;background:var(--sv-moon);opacity:.12;pointer-events:none}
.sv-title{margin:0;font-size:26px;line-height:1.2;font-weight:650;letter-spacing:.2px}
.sv-sub{margin:4px 0 0;color:var(--sv-muted);font-size:14px}
.sv-run{display:flex;flex-direction:column;align-items:flex-end;gap:6px;max-width:340px}
.sv-run-status{color:var(--sv-muted);font-size:13px;text-align:right}
.sv-btn{display:inline-flex;align-items:center;gap:8px;min-height:36px;padding:0 14px;border-radius:8px;border:1px solid var(--sv-line2);background:var(--sv-panel2);color:var(--sv-text);font:inherit;font-weight:550;cursor:pointer}
.sv-btn:hover:not(:disabled){border-color:var(--sv-muted)}
.sv-btn:disabled{opacity:.6;cursor:not-allowed}
.sv-btn-primary{background:var(--sv-accent);border-color:var(--sv-accent);color:var(--sv-accent-ink)}
.sv-btn-primary:hover:not(:disabled){filter:brightness(1.06);border-color:var(--sv-accent)}
.sv-btn-small{min-height:28px;padding:0 10px;font-size:13px;font-weight:500}
.sv-link-btn{background:none;border:0;padding:0;color:var(--sv-marker);font:inherit;text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.sv-banner{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;border:1px solid var(--sv-line2);border-radius:10px;padding:10px 16px;margin-bottom:16px;background:var(--sv-panel)}
.sv-banner p{margin:0}
.sv-banner-warn{border-left:4px solid var(--sv-restless)}
.sv-banner-demo{border-left:4px solid var(--sv-accent)}
.sv-banner-error{border-left:4px solid var(--sv-error)}
.sv-section{border:1px solid var(--sv-line);border-radius:12px;background:var(--sv-panel);padding:20px 24px;margin-bottom:16px;min-width:0}
.sv-section-head{display:flex;gap:12px;align-items:baseline;justify-content:space-between;flex-wrap:wrap;margin-bottom:12px}
.sv-h2{margin:0;font-size:20px;line-height:1.3;font-weight:620}
.sv-h3{margin:0 0 8px;font-size:16px;font-weight:600}
.sv-meta{color:var(--sv-muted);font-size:13px;margin:0}
.sv-demo-tag{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;letter-spacing:.4px;text-transform:uppercase;color:var(--sv-accent);border:1px solid var(--sv-accent);border-radius:999px;padding:2px 8px}
.sv-summary{margin:0 0 16px;font-size:16px;line-height:1.55;max-width:72ch}
.sv-group{margin-top:16px}
.sv-group-head{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:14px;font-weight:650;letter-spacing:.3px;text-transform:uppercase;color:var(--sv-muted)}
.sv-entry{border:1px solid var(--sv-line);border-radius:10px;padding:12px 16px;background:var(--sv-bg2);margin-bottom:8px;min-width:0}
.sv-entry-alarm{border-left:4px solid var(--sv-possessed)}
.sv-entry-watch{border-left:4px solid var(--sv-restless)}
.sv-entry-ignore{border-left:4px solid var(--sv-line2)}
.sv-entry-not-judged{border-left:4px dashed var(--sv-faint)}
.sv-entry-top{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.sv-entry-pkg{font-weight:600;overflow-wrap:anywhere}
.sv-entry-reason{margin:6px 0 0;overflow-wrap:anywhere}
.sv-proof{margin:6px 0 0;color:var(--sv-muted);font-size:13px;overflow-wrap:anywhere}
.sv-chip{display:inline-flex;align-items:center;gap:4px;border-radius:999px;padding:1px 8px;font-size:12px;font-weight:600;border:1px solid var(--sv-line2);color:var(--sv-text);background:var(--sv-panel2);white-space:nowrap}
.sv-chip-alarm{border-color:var(--sv-possessed);color:var(--sv-possessed)}
.sv-chip-watch{border-color:var(--sv-restless);color:var(--sv-restless)}
.sv-chip-Possessed{border-color:var(--sv-possessed);color:var(--sv-possessed)}
.sv-chip-Dead{border-color:var(--sv-dead);color:var(--sv-dead)}
.sv-chip-Haunted{border-color:var(--sv-haunted);color:var(--sv-haunted)}
.sv-chip-Restless{border-color:var(--sv-restless);color:var(--sv-restless)}
.sv-chip-Alive{border-color:var(--sv-alive);color:var(--sv-alive)}
.sv-details summary{cursor:pointer;color:var(--sv-muted);font-weight:550}
.sv-part{border-top:1px solid var(--sv-line);padding-top:12px;margin-top:12px}
.sv-list{list-style:none;margin:0;padding:0}
.sv-list>li{padding:8px 0;border-top:1px solid var(--sv-line)}
.sv-list>li:first-child{border-top:0}
.sv-table-wrap{overflow-x:auto;max-width:100%}
.sv-table{width:100%;border-collapse:collapse;font-size:13px}
.sv-table th{text-align:left;font-weight:600;color:var(--sv-muted);padding:8px;border-bottom:1px solid var(--sv-line2);white-space:nowrap}
.sv-table td{padding:8px;border-bottom:1px solid var(--sv-line);vertical-align:top;overflow-wrap:anywhere}
.sv-tabs{display:flex;gap:4px;flex-wrap:wrap;border-bottom:1px solid var(--sv-line2);margin-bottom:16px}
.sv-tab{background:none;border:0;border-bottom:2px solid transparent;color:var(--sv-muted);font:inherit;font-weight:550;padding:8px 12px;cursor:pointer}
.sv-tab[aria-selected="true"]{color:var(--sv-text);border-bottom-color:var(--sv-accent)}
.sv-graves{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:12px}
.sv-grave{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 8px 10px;border:1px solid var(--sv-line);border-radius:10px;background:var(--sv-bg2);color:var(--sv-text);font:inherit;cursor:pointer;min-width:0;transition:transform .15s ease,border-color .15s ease}
.sv-grave:hover{transform:translateY(-2px);border-color:var(--sv-line2)}
.sv-grave[aria-pressed="true"]{border-color:var(--sv-accent)}
.sv-grave svg{display:block}
.sv-grave-name{font-size:13px;font-weight:600;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sv-grave-version{font-size:12px;color:var(--sv-muted)}
.sv-drawer{border:1px solid var(--sv-line2);border-radius:10px;background:var(--sv-bg2);padding:16px;margin-top:16px}
.sv-kv{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;margin:0}
.sv-kv dt{color:var(--sv-muted)}
.sv-kv dd{margin:0;overflow-wrap:anywhere}
.sv-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}
.sv-box{border:1px solid var(--sv-line);border-radius:10px;padding:12px 16px;background:var(--sv-bg2);min-width:0}
.sv-box-head{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:14px;font-weight:650}
.sv-count{color:var(--sv-muted);font-weight:500}
.sv-note{color:var(--sv-muted);font-size:13px}
.sv-empty{border:1px dashed var(--sv-line2);border-radius:10px;padding:16px;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.sv-empty p{margin:0}
.sv-log li{display:grid;grid-template-columns:20px 170px minmax(0,1fr);gap:8px;align-items:start;font-size:13px}
.sv-log time{color:var(--sv-muted);white-space:nowrap}
.sv-level-warn{color:var(--sv-restless)}
.sv-level-error{color:var(--sv-error)}
.sv-nights{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}
.sv-night{display:inline-flex;flex-direction:column;align-items:flex-start;min-width:96px;padding:6px 10px;border:1px solid var(--sv-line);border-radius:8px;background:var(--sv-bg2);color:var(--sv-text);font:inherit;font-size:12px;cursor:pointer}
.sv-night[aria-current="true"]{border-color:var(--sv-accent)}
.sv-night-missed{border-style:dashed;color:var(--sv-muted);cursor:default}
.sv-replays{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
.sv-step{border:1px solid var(--sv-line);border-radius:10px;padding:16px;background:var(--sv-bg2)}
.sv-box h4{margin-top:16px}
.sv-step-nav{display:flex;gap:8px;align-items:center;margin-top:12px;flex-wrap:wrap}
.sv-form{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px 24px}
.sv-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.sv-field label,.sv-field legend{font-weight:600;font-size:13px}
.sv-field input,.sv-field textarea,.sv-field select{font:inherit;color:var(--sv-text);background:var(--sv-bg2);border:1px solid var(--sv-line2);border-radius:8px;padding:8px 10px;min-width:0;width:100%}
.sv-field textarea{min-height:72px;resize:vertical}
.sv-check{flex-direction:row;align-items:center;gap:8px}
.sv-check input{width:auto}
.sv-errors{color:var(--sv-error);margin:8px 0 0;padding-left:20px}
.sv-sr{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (max-width:720px){.sv-two,.sv-form{grid-template-columns:minmax(0,1fr)}.sv-root{padding:16px}.sv-log li{grid-template-columns:20px minmax(0,1fr)}.sv-log time{grid-column:2}}
@media (prefers-reduced-motion:reduce){.sv-root *,.sv-root *::before,.sv-root *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}.sv-grave:hover{transform:none}}
`;
// src/logic/state-look.ts
var STATE_ORDER = [
	"Possessed",
	"Dead",
	"Haunted",
	"Restless",
	"Alive"
];
var STATE_LOOK = {
	Possessed: {
		state: "Possessed",
		label: "Possessed",
		form: "stone-cracked",
		icon: "Flame",
		meaning: "Its hands or its behaviour changed in a way that looks like a takeover."
	},
	Dead: {
		state: "Dead",
		label: "Dead",
		form: "cross",
		icon: "Skull",
		meaning: "Deprecated, or abandoned with an open advisory."
	},
	Haunted: {
		state: "Haunted",
		label: "Haunted",
		form: "stone-ghost",
		icon: "Ghost",
		meaning: "A high or critical advisory is open."
	},
	Restless: {
		state: "Restless",
		label: "Restless",
		form: "stone-tilted",
		icon: "Hourglass",
		meaning: "No release for a long time, or not enough could be read."
	},
	Alive: {
		state: "Alive",
		label: "Alive",
		form: "stone-round",
		icon: "Sprout",
		meaning: "No rule matched."
	}
};
function lookOf(state) {
	return STATE_LOOK[state] ?? STATE_LOOK.Restless;
}
var VERDICT_ORDER = [
	"alarm",
	"watch",
	"ignore",
	"not-judged"
];
var VERDICT_LOOK = {
	alarm: {
		verdict: "alarm",
		label: "Alarm",
		heading: "Alarms",
		icon: "Siren"
	},
	watch: {
		verdict: "watch",
		label: "Watch",
		heading: "Watch",
		icon: "Eye"
	},
	ignore: {
		verdict: "ignore",
		label: "Ignore",
		heading: "Ignored",
		icon: "CircleCheck"
	},
	"not-judged": {
		verdict: "not-judged",
		label: "Not judged",
		heading: "Not judged",
		icon: "CircleHelp"
	}
};
var KIND_TEXT = {
	"new-package": "new package",
	"removed-package": "package removed",
	"version-changed": "version changed",
	"state-changed": "state changed",
	"advisory-added": "advisory added",
	"maintainer-change": "maintainer changed",
	"provenance-regression": "provenance lost",
	"new-install-script": "install script added",
	"new-dependency-risk": "risky new dependency",
	"publisher-token": "publisher moved to a token",
	"publisher-change": "publisher changed",
	"signal-unavailable": "signal could not be read",
	"not-comparable": "could not be compared tonight",
	"target-unavailable": "target could not be read",
	"package-unavailable": "version could not be found"
};
function kindText(kind) {
	return KIND_TEXT[kind] ?? kind;
}
// src/logic/brief-groups.ts
function groupBrief(brief) {
	const counts = {
		alarm: 0,
		watch: 0,
		ignore: 0,
		"not-judged": 0
	};
	const by = {
		alarm: [],
		watch: [],
		ignore: [],
		"not-judged": []
	};
	for (const entry of brief.entries ?? []) {
		const verdict = VERDICT_ORDER.includes(entry.verdict) ? entry.verdict : "not-judged";
		by[verdict].push(entry);
		counts[verdict] += 1;
	}
	return {
		groups: VERDICT_ORDER.filter((v) => by[v].length > 0).map((verdict) => ({
			verdict,
			entries: by[verdict]
		})),
		keptQuiet: brief.keptQuiet ?? [],
		counts
	};
}
function briefKind(brief) {
	if (brief.kind === "first-look" || brief.kind === "quiet" || brief.kind === "judged") return brief.kind;
	return brief.entries && brief.entries.length ? "judged" : "quiet";
}
function briefTitle(brief) {
	const kind = briefKind(brief);
	if (kind === "first-look") return "First look";
	if (kind === "quiet") return "Quiet night";
	const { counts } = groupBrief(brief);
	if (counts.alarm) return `${counts.alarm} alarm${counts.alarm === 1 ? "" : "s"}`;
	if (counts.watch) return `${counts.watch} to watch`;
	if (counts["not-judged"]) return `${counts["not-judged"]} not judged`;
	return "Nothing to act on";
}
// src/components/icon.tsx
var ICONS = {
	CircleCheck,
	CircleHelp,
	Clock,
	Eye,
	Flame,
	Ghost,
	Hourglass,
	Info,
	Moon,
	Play,
	Siren,
	Skull,
	Sprout,
	TriangleAlert
};
function Icon({ name, size = 16 }) {
	const Component = ICONS[name];
	return /* @__PURE__ */ jsx(Component, {
		size,
		"aria-hidden": "true",
		focusable: "false"
	});
}
var CUT_MARK = " [cut]";
function clip(value, max = 500) {
	const text = typeof value === "string" ? value : value === null || value === void 0 ? "" : String(value);
	const chars = Array.from(text);
	if (chars.length <= max) return {
		text,
		cut: false
	};
	return {
		text: chars.slice(0, max).join(""),
		cut: true
	};
}
// src/components/outside-text.tsx
function OutsideText({ value, max }) {
	const { text, cut } = clip(value, max);
	return /* @__PURE__ */ jsxs(Fragment, { children: [text, cut ? /* @__PURE__ */ jsx("span", {
		className: "sv-note",
		title: "This text was longer than 500 characters and was cut.",
		children: CUT_MARK
	}) : null] });
}
// src/components/source-time.tsx
function isWebLink(value) {
	return /^https:\/\/[^\s]+$/.test(value);
}
function SourceTime({ source, fetchedAt, timeZone }) {
	if (!source) return /* @__PURE__ */ jsx("span", { children: "No source" });
	return /* @__PURE__ */ jsxs("span", { children: [
		isWebLink(source) ? /* @__PURE__ */ jsx("a", {
			href: source,
			target: "_blank",
			rel: "noreferrer noopener",
			children: /* @__PURE__ */ jsx(OutsideText, {
				value: source,
				max: 160
			})
		}) : /* @__PURE__ */ jsx("code", { children: /* @__PURE__ */ jsx(OutsideText, {
			value: source,
			max: 160
		}) }),
		", read ",
		/* @__PURE__ */ jsx("time", {
			dateTime: fetchedAt ?? void 0,
			children: formatTime(fetchedAt, timeZone)
		})
	] });
}
// src/components/target-names.tsx
var TargetNames = createContext(/* @__PURE__ */ new Map());
function nameOfTarget(id, label, names) {
	if (label) return label;
	const known = names.get(id);
	if (known) return known;
	if (id === "workspace") return "Workspace";
	return id;
}
function useTargetName() {
	const names = useContext(TargetNames);
	return (id, label) => nameOfTarget(id, label, names);
}
var UNREADABLE_KINDS = /* @__PURE__ */ new Set(["target-unavailable", "package-unavailable"]);
// src/components/brief-entry.tsx
function BriefEntryCard({ entry, timeZone }) {
	const look = VERDICT_LOOK[entry.verdict] ?? VERDICT_LOOK["not-judged"];
	const targetName = useTargetName()(entry.target, entry.targetLabel);
	const whole = entry.kind === "target-unavailable";
	const change = whole ? "could not be read tonight" : `${kindText(entry.kind)}${entry.from || entry.to ? `: ${entry.from ?? "none"} to ${entry.to ?? "none"}` : ""}`;
	return /* @__PURE__ */ jsxs("article", {
		className: `sv-entry sv-entry-${entry.verdict}`,
		"aria-label": `${look.label}: ${entry.package}`,
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "sv-entry-top",
				children: [
					/* @__PURE__ */ jsxs("span", {
						className: `sv-chip sv-chip-${entry.verdict}`,
						children: [/* @__PURE__ */ jsx(Icon, {
							name: look.icon,
							size: 13
						}), look.label]
					}),
					/* @__PURE__ */ jsx("span", {
						className: "sv-entry-pkg",
						children: /* @__PURE__ */ jsx(OutsideText, {
							value: whole ? targetName : entry.package,
							max: 200
						})
					}),
					/* @__PURE__ */ jsx("span", {
						className: "sv-note",
						children: whole ? change : /* @__PURE__ */ jsxs(Fragment, { children: [
							"in ",
							/* @__PURE__ */ jsx(OutsideText, {
								value: targetName,
								max: 200
							}),
							", ",
							change
						] })
					})
				]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "sv-entry-reason",
				children: /* @__PURE__ */ jsx(OutsideText, {
					value: entry.reason,
					max: 400
				})
			}),
			entry.safeVersion ? /* @__PURE__ */ jsxs("p", {
				className: "sv-proof",
				children: [
					"Safe version to move to: ",
					/* @__PURE__ */ jsx("strong", {
						className: "sv-mono",
						children: /* @__PURE__ */ jsx(OutsideText, {
							value: entry.safeVersion,
							max: 80
						})
					}),
					entry.remedySummary ? /* @__PURE__ */ jsxs(Fragment, { children: [". Sexton: ", /* @__PURE__ */ jsx(OutsideText, {
						value: entry.remedySummary,
						max: 300
					})] }) : null
				]
			}) : null,
			entry.verdict === "not-judged" ? null : /* @__PURE__ */ jsxs("p", {
				className: "sv-proof",
				children: [
					"Proof: ",
					/* @__PURE__ */ jsx("strong", { children: entry.signal }),
					", ",
					/* @__PURE__ */ jsx(SourceTime, {
						source: entry.sourceUrl,
						fetchedAt: entry.fetchedAt,
						timeZone
					})
				]
			})
		]
	});
}
// src/components/demo-tag.tsx
function DemoTag() {
	return /* @__PURE__ */ jsx("span", {
		className: "sv-demo-tag",
		children: "Demo data"
	});
}
// src/components/state-chip.tsx
function StateChip({ state }) {
	const look = lookOf(state);
	return /* @__PURE__ */ jsxs("span", {
		className: `sv-chip sv-chip-${look.state}`,
		"data-state": look.state,
		children: [/* @__PURE__ */ jsx(Icon, {
			name: look.icon,
			size: 13
		}), look.label]
	});
}
// src/logic/unreadable.ts
function unreadableAdvice(kind) {
	switch (kind) {
		case "timeout": return "Sexton did not finish within the time limit. The scan waits on the npm registry and the advisory service, and they were slow to answer. Press Run tonight's rounds now to try again.";
		case "sexton": return "Sexton could not start. Check the Sexton command in Settings, then press Run tonight's rounds now.";
		case "time-limit": return "The round ran out of time before this target. Press Run tonight's rounds now to try again.";
		case "scan": return "Sexton could not scan it. Check that the address is right and the repository is public.";
		default: return "Press Run tonight's rounds now to try again.";
	}
}
function bareReason(reason) {
	return String(reason ?? "unknown").trim().replace(/[\s.]+$/, "") || "unknown";
}
// src/components/first-look.tsx
function FirstLook({ parts, timeZone }) {
	return /* @__PURE__ */ jsxs("div", { children: [parts.map((part) => /* @__PURE__ */ jsxs("div", {
		className: "sv-part",
		children: [/* @__PURE__ */ jsxs("h3", {
			className: "sv-h3",
			children: ["First look at ", /* @__PURE__ */ jsx(OutsideText, {
				value: part.label,
				max: 120
			})]
		}), part.status !== "ok" ? /* @__PURE__ */ jsxs("p", { children: [
			"Could not be read on its first night: ",
			/* @__PURE__ */ jsx(OutsideText, {
				value: bareReason(part.reason),
				max: 500
			}),
			". Nothing is known about it yet."
		] }) : /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsxs("p", {
			className: "sv-meta",
			children: [
				part.scanned ?? 0,
				" package(s) scanned.",
				" ",
				part.packages.length ? `${part.packages.length} already Possessed, Dead or Haunted.` : "None Possessed, Dead or Haunted from what could be read.",
				part.unreadPackages ? ` ${part.unreadPackages} package(s) had signals that could not be read.` : ""
			]
		}), part.packages.length ? /* @__PURE__ */ jsx("ul", {
			className: "sv-list",
			children: part.packages.map((p) => /* @__PURE__ */ jsxs("li", { children: [
				/* @__PURE__ */ jsxs("div", {
					className: "sv-entry-top",
					children: [
						/* @__PURE__ */ jsx(StateChip, { state: p.state }),
						/* @__PURE__ */ jsx("span", {
							className: "sv-entry-pkg",
							children: /* @__PURE__ */ jsx(OutsideText, {
								value: p.name,
								max: 200
							})
						}),
						/* @__PURE__ */ jsx("span", {
							className: "sv-mono",
							children: p.version
						})
					]
				}),
				/* @__PURE__ */ jsx("div", {
					className: "sv-entry-reason",
					children: /* @__PURE__ */ jsx(OutsideText, {
						value: p.reason,
						max: 300
					})
				}),
				p.safeVersion ? /* @__PURE__ */ jsxs("div", {
					className: "sv-proof",
					children: [
						"Safe version to move to: ",
						/* @__PURE__ */ jsx("strong", {
							className: "sv-mono",
							children: /* @__PURE__ */ jsx(OutsideText, {
								value: p.safeVersion,
								max: 80
							})
						}),
						p.remedySummary ? /* @__PURE__ */ jsxs(Fragment, { children: [". Sexton: ", /* @__PURE__ */ jsx(OutsideText, {
							value: p.remedySummary,
							max: 300
						})] }) : null
					]
				}) : null,
				/* @__PURE__ */ jsx("div", {
					className: "sv-proof",
					children: p.proof.length ? p.proof.map((c) => /* @__PURE__ */ jsxs("div", { children: [
						/* @__PURE__ */ jsx("strong", { children: c.signal }),
						", ",
						/* @__PURE__ */ jsx(SourceTime, {
							source: c.source,
							fetchedAt: c.fetchedAt,
							timeZone
						})
					] }, c.signal)) : "No readable signal backs this State tonight."
				})
			] }, p.name))
		}) : null] })]
	}, part.target)), /* @__PURE__ */ jsx("p", {
		className: "sv-note",
		style: { marginTop: 12 },
		children: "Changes are reported from the next night."
	})] });
}
// src/components/brief-section.tsx
function roundLabel(r) {
	if (r.closed) return "could not be read";
	if (!r.brief) return r.status === "failed" ? "failed" : "no brief";
	if (r.brief.kind === "first-look") return "first look";
	const a = r.brief.verdicts.alarm ?? 0;
	if (a) return `${a} alarm${a === 1 ? "" : "s"}`;
	if (r.brief.kind === "quiet") return "quiet";
	return "judged";
}
var BriefSection = forwardRef(function BriefSection({ brief, demo, timeZone, nights, shownRound, onPickRound, emptyAction }, headingRef) {
	return /* @__PURE__ */ jsxs("section", {
		className: "sv-section",
		"aria-labelledby": "sv-brief",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "sv-section-head",
				children: [/* @__PURE__ */ jsx("h2", {
					className: "sv-h2",
					id: "sv-brief",
					ref: headingRef,
					tabIndex: -1,
					children: brief ? `Morning brief: ${briefTitle(brief)}` : "Morning brief"
				}), demo ? /* @__PURE__ */ jsx(DemoTag, {}) : null]
			}),
			!brief ? /* @__PURE__ */ jsxs("div", {
				className: "sv-empty",
				children: [/* @__PURE__ */ jsx("p", { children: "No rounds yet. The sexton is still lacing his boots." }), emptyAction ? /* @__PURE__ */ jsx("button", {
					type: "button",
					className: "sv-btn",
					onClick: emptyAction.onPress,
					children: emptyAction.label
				}) : null]
			}) : /* @__PURE__ */ jsx(BriefBody, {
				brief,
				timeZone
			}),
			nights.length ? /* @__PURE__ */ jsxs("nav", {
				"aria-label": "Earlier nights",
				children: [/* @__PURE__ */ jsx("h3", {
					className: "sv-h3",
					style: { marginTop: 20 },
					children: "Earlier nights"
				}), /* @__PURE__ */ jsx("div", {
					className: "sv-nights",
					children: nights.map((n) => n.missed ? /* @__PURE__ */ jsxs("span", {
						className: "sv-night sv-night-missed",
						children: [/* @__PURE__ */ jsx("strong", { children: n.night }), "missed"]
					}, n.night) : n.rounds.map((r) => /* @__PURE__ */ jsxs("button", {
						type: "button",
						className: "sv-night",
						"aria-current": r.id === shownRound,
						onClick: () => onPickRound(r),
						children: [
							/* @__PURE__ */ jsx("strong", { children: n.night }),
							n.rounds.length > 1 ? `round ${r.id.slice(11)}, ` : "",
							roundLabel(r)
						]
					}, r.id)))
				})]
			}) : null
		]
	});
});
function BriefBody({ brief, timeZone }) {
	const kind = briefKind(brief);
	const { groups, keptQuiet } = groupBrief(brief);
	const targetName = useTargetName();
	return /* @__PURE__ */ jsxs(Fragment, { children: [
		/* @__PURE__ */ jsxs("p", {
			className: "sv-meta",
			children: [
				"Night ",
				brief.night,
				brief.roundId ? `, round ${brief.roundId.slice(11)}` : "",
				". Round finished ",
				formatTime(brief.finishedAt, timeZone),
				", ",
				brief.roundStatus ?? "status unknown",
				". Written by ",
				brief.writtenBy === "judge" ? "the Judge" : brief.writtenBy === "writer" ? "the Writer, because the Judge gave no usable answer" : "the nightly job, with no model",
				"."
			]
		}),
		/* @__PURE__ */ jsx("p", {
			className: "sv-summary",
			children: /* @__PURE__ */ jsx(OutsideText, {
				value: brief.summary,
				max: 500
			})
		}),
		brief.firstLook && brief.firstLook.length ? /* @__PURE__ */ jsx(FirstLook, {
			parts: brief.firstLook,
			timeZone
		}) : null,
		brief.unreadable && brief.unreadable.length ? /* @__PURE__ */ jsxs("div", {
			className: "sv-group",
			children: [
				/* @__PURE__ */ jsxs("h3", {
					className: "sv-group-head",
					children: ["Could not be read tonight ", /* @__PURE__ */ jsx("span", {
						className: "sv-count",
						children: brief.unreadable.length
					})]
				}),
				/* @__PURE__ */ jsx("p", {
					className: "sv-note",
					children: "No model was asked about these. There was nothing to judge."
				}),
				/* @__PURE__ */ jsx("ul", {
					className: "sv-list",
					children: brief.unreadable.map((u) => /* @__PURE__ */ jsxs("li", { children: [
						/* @__PURE__ */ jsx("strong", { children: /* @__PURE__ */ jsx(OutsideText, {
							value: u.package === "*" ? u.label : `${u.package} in ${u.label}`,
							max: 300
						}) }),
						" ",
						"could not be read at ",
						/* @__PURE__ */ jsx("time", {
							dateTime: u.at,
							children: formatTime(u.at, timeZone)
						}),
						". Reason: ",
						/* @__PURE__ */ jsx(OutsideText, {
							value: bareReason(u.reason),
							max: 200
						}),
						". ",
						unreadableAdvice(u.reasonKind)
					] }, u.changeId))
				})
			]
		}) : null,
		brief.notComparable && brief.notComparable.length ? /* @__PURE__ */ jsxs("div", {
			className: "sv-group",
			children: [
				/* @__PURE__ */ jsxs("h3", {
					className: "sv-group-head",
					children: ["Could not be compared tonight ", /* @__PURE__ */ jsx("span", {
						className: "sv-count",
						children: brief.notComparable.length
					})]
				}),
				/* @__PURE__ */ jsx("p", {
					className: "sv-note",
					children: "Some signals of these packages could not be read, so tonight is not compared with the last full read. No model was asked about them. They are judged again after a full read."
				}),
				/* @__PURE__ */ jsx("ul", {
					className: "sv-list",
					children: brief.notComparable.map((n) => /* @__PURE__ */ jsxs("li", { children: [
						/* @__PURE__ */ jsx("strong", { children: /* @__PURE__ */ jsx(OutsideText, {
							value: n.package,
							max: 200
						}) }),
						" ",
						"in ",
						/* @__PURE__ */ jsx(OutsideText, {
							value: n.label,
							max: 200
						}),
						". Could not be read: ",
						/* @__PURE__ */ jsx(OutsideText, {
							value: n.signals.join(", "),
							max: 400
						}),
						".",
						n.nights >= 3 ? ` Not fully read for ${n.nights} nights in a row.` : "",
						n.lastReadNight ? ` Last full read: night ${n.lastReadNight}.` : " There is no full read yet."
					] }, n.changeId))
				})
			]
		}) : null,
		groups.map((g) => /* @__PURE__ */ jsxs("div", {
			className: "sv-group",
			children: [/* @__PURE__ */ jsxs("h3", {
				className: "sv-group-head",
				children: [
					/* @__PURE__ */ jsx(Icon, { name: VERDICT_LOOK[g.verdict].icon }),
					VERDICT_LOOK[g.verdict].heading,
					" ",
					/* @__PURE__ */ jsx("span", {
						className: "sv-count",
						children: g.entries.length
					})
				]
			}), g.verdict === "ignore" ? /* @__PURE__ */ jsxs("details", {
				className: "sv-details",
				children: [/* @__PURE__ */ jsxs("summary", { children: [
					"Show ",
					g.entries.length,
					" ignored change(s) with their reasons"
				] }), g.entries.map((e) => /* @__PURE__ */ jsx(BriefEntryCard, {
					entry: e,
					timeZone
				}, e.changeId))]
			}) : g.entries.map((e) => /* @__PURE__ */ jsx(BriefEntryCard, {
				entry: e,
				timeZone
			}, e.changeId))]
		}, g.verdict)),
		keptQuiet.length ? /* @__PURE__ */ jsxs("div", {
			className: "sv-group",
			children: [/* @__PURE__ */ jsxs("h3", {
				className: "sv-group-head",
				children: ["Kept quiet ", /* @__PURE__ */ jsx("span", {
					className: "sv-count",
					children: keptQuiet.length
				})]
			}), /* @__PURE__ */ jsx("ul", {
				className: "sv-list",
				children: keptQuiet.map((k) => /* @__PURE__ */ jsxs("li", { children: [
					/* @__PURE__ */ jsx("strong", { children: /* @__PURE__ */ jsx(OutsideText, {
						value: k.change.package,
						max: 200
					}) }),
					" ",
					"in ",
					/* @__PURE__ */ jsx(OutsideText, {
						value: targetName(k.change.target, k.change.targetLabel),
						max: 200
					}),
					", ",
					kindText(k.change.kind),
					". Kept quiet by you until ",
					formatDate(k.waiver.expiresAt, timeZone),
					". Your reason: ",
					/* @__PURE__ */ jsx(OutsideText, {
						value: k.waiver.reason,
						max: 300
					})
				] }, k.change.id))
			})]
		}) : null,
		brief.leftOut ? /* @__PURE__ */ jsxs("p", {
			className: "sv-note",
			children: [brief.leftOut, " more material change(s) were left out of this Brief by the cap of 25."]
		}) : null,
		kind === "judged" && brief.notes && brief.notes.length ? /* @__PURE__ */ jsxs("details", {
			className: "sv-details",
			style: { marginTop: 12 },
			children: [/* @__PURE__ */ jsxs("summary", { children: [
				"What the Writer set aside (",
				brief.notes.length,
				")"
			] }), /* @__PURE__ */ jsx("ul", { children: brief.notes.map((n, i) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsx(OutsideText, {
				value: n,
				max: 300
			}) }, i)) })]
		}) : null
	] });
}
// src/components/changes-section.tsx
function ChangesSection({ doc, targets, demo, firstNight, olderShown, timeZone = "UTC" }) {
	const material = new Set(doc.material ?? []);
	const unreadable = new Set(doc.unreadable ?? []);
	const already = new Set(doc.alreadyJudged ?? []);
	const notComparable = new Set(doc.notComparable ?? []);
	const quiet = new Map((doc.keptQuiet ?? []).map((k) => [k.change.id, k.waiver.expiresAt]));
	const label = (id, given) => given || (targets.find((t) => t.id === id)?.kind === "workspace" ? "Workspace" : targets.find((t) => t.id === id)?.label) || (id === "workspace" ? "Workspace" : id);
	return /* @__PURE__ */ jsxs("section", {
		className: "sv-section",
		"aria-labelledby": "sv-changes",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "sv-section-head",
				children: [/* @__PURE__ */ jsx("h2", {
					className: "sv-h2",
					id: "sv-changes",
					children: "What changed overnight"
				}), demo ? /* @__PURE__ */ jsx(DemoTag, {}) : null]
			}),
			olderShown ? /* @__PURE__ */ jsx("p", {
				className: "sv-note",
				children: "This shows the latest round, not the earlier night picked above."
			}) : null,
			!doc.changes.length ? /* @__PURE__ */ jsx("div", {
				className: "sv-empty",
				children: firstNight ? /* @__PURE__ */ jsx("p", { children: "There is no earlier round to compare with yet. Changes are reported from the next night." }) : /* @__PURE__ */ jsx("p", { children: "Nothing changed since the last round. The ground is undisturbed." })
			}) : /* @__PURE__ */ jsx("div", {
				className: "sv-table-wrap",
				children: /* @__PURE__ */ jsxs("table", {
					className: "sv-table",
					children: [/* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsxs("tr", { children: [
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "Package"
						}),
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "Target"
						}),
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "Change"
						}),
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "From"
						}),
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "To"
						}),
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "State"
						}),
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "Safe version"
						}),
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "Sent to the Judge"
						})
					] }) }), /* @__PURE__ */ jsx("tbody", { children: doc.changes.map((c) => /* @__PURE__ */ jsxs("tr", { children: [
						/* @__PURE__ */ jsx("td", { children: c.package === "*" ? "the whole target" : /* @__PURE__ */ jsx(OutsideText, {
							value: c.package,
							max: 200
						}) }),
						/* @__PURE__ */ jsx("td", { children: /* @__PURE__ */ jsx(OutsideText, {
							value: label(c.target, c.targetLabel),
							max: 200
						}) }),
						/* @__PURE__ */ jsx("td", { children: c.kind === "target-unavailable" ? /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx(OutsideText, {
							value: label(c.target, c.targetLabel),
							max: 500
						}), " could not be read tonight"] }) : kindText(c.kind) }),
						/* @__PURE__ */ jsx("td", {
							className: "sv-mono",
							children: c.kind === "target-unavailable" || c.kind === "not-comparable" ? "" : /* @__PURE__ */ jsx(OutsideText, {
								value: c.from ?? "none",
								max: 80
							})
						}),
						/* @__PURE__ */ jsx("td", {
							className: "sv-mono",
							children: c.kind === "target-unavailable" || c.kind === "not-comparable" ? "" : /* @__PURE__ */ jsx(OutsideText, {
								value: c.to ?? "none",
								max: 80
							})
						}),
						/* @__PURE__ */ jsx("td", { children: c.state ? /* @__PURE__ */ jsx(StateChip, { state: c.state }) : null }),
						/* @__PURE__ */ jsx("td", {
							className: "sv-mono",
							children: c.remedy?.safeVersion ? /* @__PURE__ */ jsx(OutsideText, {
								value: c.remedy.safeVersion,
								max: 80
							}) : "none proposed"
						}),
						/* @__PURE__ */ jsx("td", { children: material.has(c.id) ? "Yes, material" : unreadable.has(c.id) ? "No, it could not be read, so there is nothing to judge" : notComparable.has(c.id) ? "No, some signals could not be read, so it could not be compared tonight" : already.has(c.id) ? "No, already sent to the Judge tonight" : quiet.has(c.id) ? `No, kept quiet by you until ${formatDate(quiet.get(c.id), timeZone)}` : "No, not material" })
					] }, c.id)) })]
				})
			})
		]
	});
}
// src/logic/fool-words.ts
function claimText(e) {
	const verdict = `It gave the verdict "${e.verdict}".`;
	if (!e.package) return `It judged a change that was never sent, id ${e.changeId.slice(0, 12)}. ${verdict}`;
	const span = e.from || e.to ? ` from ${e.from ?? "none"} to ${e.to ?? "none"}` : "";
	return `It judged ${e.package === "*" ? `the whole target ${e.targetLabel ?? e.target ?? "that was scanned"}` : e.package}: ${kindText(e.kind ?? "").toLowerCase()}${span}. ${verdict}`;
}
function plainProblem(problem, e) {
	switch (problem) {
		case "An entry named a change that was not sent.": return "No such change was sent to the Judge.";
		case "A second entry named the same change.": return "The same change was judged twice.";
		case "An entry had no valid verdict.": return `"${e.verdict}" is not a verdict. The Judge may only say alarm, watch or ignore.`;
		case "An entry reason was empty or longer than 400 characters.": return "It gave no reason, or a reason too long to check.";
		case "An entry had no signal, source or time.": return "Its proof has no signal, no source or no time that can be read.";
		case "An entry proof did not match a readable signal of the evidence.": return "Its proof points to a source that is not in the evidence for this change.";
		case "An entry cited recorded history, which only a replay may cite.": return "It cites recorded history, which only a replay may cite.";
		case "An entry named a safe version that is not in the evidence.": return "It names a safe version that Sexton did not propose.";
		default: return problem;
	}
}
// src/components/fool-box.tsx
var FOOL_NOTE = "This sends a prepared false Brief for the current round to the Writer's Brief checks. It cites a source that is not in the evidence, gives a verdict that does not exist and judges a change that was never sent. It is never stored and never shown as a Brief.";
function FoolBox({ api }) {
	const [result, setResult] = useState(null);
	const [problem, setProblem] = useState(null);
	return /* @__PURE__ */ jsxs("div", {
		className: "sv-box",
		style: { marginTop: 12 },
		children: [
			/* @__PURE__ */ jsx("h3", {
				className: "sv-h3",
				id: "sv-fool",
				children: "Try to fool it"
			}),
			/* @__PURE__ */ jsx("p", {
				className: "sv-note",
				children: FOOL_NOTE
			}),
			/* @__PURE__ */ jsx("button", {
				type: "button",
				className: "sv-btn sv-btn-small",
				onClick: async () => {
					setProblem(null);
					try {
						setResult(await api.fool());
					} catch (err) {
						setProblem(err instanceof ApiError ? err.message : "The Writer could not answer.");
					}
				},
				children: "Send a false Brief to the checks"
			}),
			result ? /* @__PURE__ */ jsxs("div", {
				role: "status",
				"aria-labelledby": "sv-fool",
				children: [
					/* @__PURE__ */ jsx("p", { children: /* @__PURE__ */ jsx("strong", { children: result.refused ? "Refused." : "Not all of it was refused." }) }),
					/* @__PURE__ */ jsx("p", { children: /* @__PURE__ */ jsx("strong", { children: "Nothing was stored." }) }),
					result.noPackageChange ? /* @__PURE__ */ jsx("p", {
						className: "sv-meta",
						children: "No round has sent a change on a package to the Judge yet, so the false Brief only judges a change that was never sent."
					}) : result.usedOlder ? /* @__PURE__ */ jsxs("p", {
						className: "sv-meta",
						children: [
							"The newest round, ",
							result.latestRoundId,
							", sent no change on a package to the Judge. So the false Brief lies about round ",
							result.roundId,
							", the newest round that did."
						]
					}) : /* @__PURE__ */ jsxs("p", {
						className: "sv-meta",
						children: [
							"The false Brief was written for round ",
							result.roundId,
							"."
						]
					}),
					/* @__PURE__ */ jsx("ol", { children: result.entries.map((e, i) => /* @__PURE__ */ jsxs("li", {
						className: "sv-fool-claim",
						children: [/* @__PURE__ */ jsx("p", { children: /* @__PURE__ */ jsx(OutsideText, {
							value: claimText(e),
							max: 300
						}) }), /* @__PURE__ */ jsxs("p", { children: [
							/* @__PURE__ */ jsx("strong", { children: "Refused:" }),
							" ",
							/* @__PURE__ */ jsx(OutsideText, {
								value: e.problems.map((p) => plainProblem(p, e)).join(" "),
								max: 500
							})
						] })]
					}, i)) })
				]
			}) : null,
			problem ? /* @__PURE__ */ jsx("p", {
				className: "sv-level-error",
				children: problem
			}) : null
		]
	});
}
// src/components/keep-quiet.tsx
var DEMO_QUIET = "This is Demo data. Turn Demo mode off to keep a real change quiet.";
var DAY = 864e5;
function QuietForm({ change, api, now, onDone }) {
	const [reason, setReason] = useState("");
	const [until, setUntil] = useState(localNight(new Date(now.getTime() + 7 * DAY), "UTC"));
	const [errors, setErrors] = useState([]);
	const min = localNight(new Date(now.getTime() + DAY), "UTC");
	const max = localNight(new Date(now.getTime() + 90 * DAY), "UTC");
	return /* @__PURE__ */ jsxs("form", {
		className: "sv-box",
		"aria-label": `Keep ${change.package} quiet`,
		onSubmit: async (event) => {
			event.preventDefault();
			setErrors([]);
			try {
				await api.keepQuiet(change.id, reason, `${until}T00:00:00Z`);
				onDone();
			} catch (err) {
				setErrors(err instanceof ApiError ? err.errors.length ? err.errors : [err.message] : ["The Writer could not answer."]);
			}
		},
		children: [
			/* @__PURE__ */ jsxs("label", {
				className: "sv-field",
				children: ["Your reason (1 to 300 characters)", /* @__PURE__ */ jsx("textarea", {
					value: reason,
					maxLength: 300,
					required: true,
					onChange: (e) => setReason(e.target.value)
				})]
			}),
			/* @__PURE__ */ jsxs("label", {
				className: "sv-field",
				children: ["Keep it quiet until", /* @__PURE__ */ jsx("input", {
					type: "date",
					value: until,
					min,
					max,
					required: true,
					onChange: (e) => setUntil(e.target.value)
				})]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "sv-step-nav",
				children: [/* @__PURE__ */ jsx("button", {
					type: "submit",
					className: "sv-btn sv-btn-small",
					children: "Keep it quiet"
				}), /* @__PURE__ */ jsx("button", {
					type: "button",
					className: "sv-btn sv-btn-small",
					onClick: onDone,
					children: "Cancel"
				})]
			}),
			errors.map((e) => /* @__PURE__ */ jsx("p", {
				className: "sv-level-error",
				children: e
			}, e))
		]
	});
}
function KeepQuiet({ api, doc, timeZone, onChanged }) {
	const [open, setOpen] = useState(null);
	const [problem, setProblem] = useState(null);
	const material = new Set(doc.changes?.material ?? []);
	const changes = (doc.changes?.changes ?? []).filter((c) => material.has(c.id) && c.package !== "*" && !UNREADABLE_KINDS.has(c.kind));
	const targetName = useTargetName();
	const quiet = doc.quiet ?? [];
	const now = new Date(doc.now);
	return /* @__PURE__ */ jsxs("div", {
		className: "sv-box",
		style: { marginTop: 12 },
		children: [
			/* @__PURE__ */ jsx("h3", {
				className: "sv-h3",
				children: "Keep a change quiet"
			}),
			doc.demo ? /* @__PURE__ */ jsx("p", {
				className: "sv-note",
				children: DEMO_QUIET
			}) : null,
			changes.length ? /* @__PURE__ */ jsx("ul", {
				className: "sv-list",
				children: changes.map((c) => /* @__PURE__ */ jsxs("li", { children: [
					/* @__PURE__ */ jsx("strong", { children: /* @__PURE__ */ jsx(OutsideText, {
						value: c.package,
						max: 200
					}) }),
					" ",
					"in ",
					/* @__PURE__ */ jsx(OutsideText, {
						value: targetName(c.target, c.targetLabel),
						max: 200
					}),
					", ",
					kindText(c.kind),
					".",
					" ",
					/* @__PURE__ */ jsx("button", {
						type: "button",
						className: "sv-btn sv-btn-small",
						disabled: doc.demo,
						onClick: () => setOpen(c.id),
						"aria-label": `Keep ${c.package} quiet`,
						children: "Keep quiet"
					}),
					open === c.id && !doc.demo ? /* @__PURE__ */ jsx(QuietForm, {
						change: c,
						api,
						now,
						onDone: () => {
							setOpen(null);
							onChanged();
						}
					}) : null
				] }, c.id))
			}) : /* @__PURE__ */ jsx("p", {
				className: "sv-note",
				children: "No material change in the latest round."
			}),
			/* @__PURE__ */ jsx("h4", {
				className: "sv-h3",
				children: "Kept quiet by you"
			}),
			quiet.length ? /* @__PURE__ */ jsx("ul", {
				className: "sv-list",
				children: quiet.map((w) => /* @__PURE__ */ jsxs("li", { children: [
					/* @__PURE__ */ jsx("strong", { children: /* @__PURE__ */ jsx(OutsideText, {
						value: w.package,
						max: 200
					}) }),
					" ",
					"in ",
					/* @__PURE__ */ jsx(OutsideText, {
						value: targetName(w.target),
						max: 200
					}),
					", ",
					kindText(w.kind),
					". Kept quiet by you until ",
					formatDate(w.expiresAt, timeZone),
					". Your reason: ",
					/* @__PURE__ */ jsx(OutsideText, {
						value: w.reason,
						max: 300
					}),
					" ",
					/* @__PURE__ */ jsx("button", {
						type: "button",
						className: "sv-btn sv-btn-small",
						disabled: doc.demo,
						"aria-label": `Stop keeping ${w.package} quiet`,
						onClick: async () => {
							setProblem(null);
							try {
								await api.stopQuiet(w.id);
								await onChanged();
							} catch (err) {
								setProblem(err instanceof ApiError ? err.message : "The Writer could not answer.");
							}
						},
						children: "Stop keeping it quiet"
					})
				] }, w.id))
			}) : /* @__PURE__ */ jsx("p", {
				className: "sv-note",
				children: "Nothing is kept quiet."
			}),
			problem ? /* @__PURE__ */ jsx("p", {
				className: "sv-level-error",
				children: problem
			}) : null
		]
	});
}
// src/components/grave-shape.tsx
var COLOUR = {
	Possessed: "var(--sv-possessed)",
	Dead: "var(--sv-dead)",
	Haunted: "var(--sv-haunted)",
	Restless: "var(--sv-restless)",
	Alive: "var(--sv-alive)"
};
function GraveShape({ look }) {
	const stroke = COLOUR[look.state];
	const common = {
		fill: "var(--sv-panel2)",
		stroke,
		strokeWidth: 2
	};
	return /* @__PURE__ */ jsxs("svg", {
		width: "56",
		height: "60",
		viewBox: "0 0 56 60",
		"aria-hidden": "true",
		focusable: "false",
		"data-form": look.form,
		children: [
			/* @__PURE__ */ jsx("rect", {
				x: "4",
				y: "54",
				width: "48",
				height: "4",
				rx: "2",
				fill: "var(--sv-line2)"
			}),
			look.form === "stone-round" && /* @__PURE__ */ jsx("path", {
				d: "M14 54V24a14 14 0 0 1 28 0v30Z",
				...common
			}),
			look.form === "stone-tilted" && /* @__PURE__ */ jsx("path", {
				d: "M16 54l-3-29a14 14 0 0 1 27.6-3.2L44 54Z",
				...common,
				transform: "rotate(-6 28 40)"
			}),
			look.form === "stone-ghost" && /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx("path", {
				d: "M14 54V24a14 14 0 0 1 28 0v30Z",
				...common
			}), /* @__PURE__ */ jsx("path", {
				d: "M22 30c0-6 12-6 12 0v12l-3-2-3 2-3-2-3 2Z",
				fill: "none",
				stroke,
				strokeWidth: "1.6"
			})] }),
			look.form === "cross" && /* @__PURE__ */ jsx("path", {
				d: "M24 54V26h-9v-8h9V8h8v10h9v8h-9v28Z",
				...common
			}),
			look.form === "stone-cracked" && /* @__PURE__ */ jsxs(Fragment, { children: [
				/* @__PURE__ */ jsx("path", {
					d: "M14 54V24a14 14 0 0 1 28 0v30Z",
					...common
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M28 12l-4 10 6 6-5 9 4 8",
					fill: "none",
					stroke,
					strokeWidth: "2",
					strokeLinecap: "round"
				}),
				/* @__PURE__ */ jsx("path", {
					d: "M16 16l-4-8M40 16l4-8",
					stroke,
					strokeWidth: "2",
					strokeLinecap: "round"
				})
			] })
		]
	});
}
// src/components/grave.tsx
function Grave({ pkg, selected, onSelect }) {
	const look = lookOf(pkg.state);
	return /* @__PURE__ */ jsxs("button", {
		type: "button",
		className: "sv-grave",
		"aria-pressed": selected,
		"aria-label": `${clip(pkg.name, 120).text} ${clip(pkg.version, 40).text}, ${look.label}`,
		onClick: onSelect,
		"data-form": look.form,
		children: [
			/* @__PURE__ */ jsx(GraveShape, { look }),
			/* @__PURE__ */ jsx("span", {
				className: "sv-grave-name",
				title: clip(pkg.name, 120).text,
				children: clip(pkg.name, 120).text
			}),
			/* @__PURE__ */ jsx("span", {
				className: "sv-grave-version",
				children: clip(pkg.version, 40).text
			}),
			/* @__PURE__ */ jsx(StateChip, { state: pkg.state })
		]
	});
}
// src/logic/workspace-view.ts
function whereText(source, app) {
	if (app && source === "Crew app") return `Crew app ${app}`;
	if (app && source === "Kiro Power") return `Kiro Power ${app}`;
	return source;
}
function usedByText(u) {
	if (u.server === "backend" && u.app) return `backend of Crew app ${u.app}`;
	return `${u.server} (${whereText(u.source, u.app)})`;
}
function workspaceView(target) {
	return {
		watched: [...target.packages].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({
			name: p.name,
			version: p.version,
			versionSource: p.versionSource,
			state: p.state,
			usedBy: (p.usedBy ?? []).map(usedByText)
		})),
		notNpm: [...target.notNpm ?? []].map((n) => ({
			server: n.server,
			launcher: n.launcher,
			where: whereText(n.source, n.app)
		})).sort((a, b) => a.where.localeCompare(b.where) || a.server.localeCompare(b.server)),
		unresolved: target.unresolved ?? []
	};
}
var REGISTRY_TODAY_TEXT = "version looked up today, not the version your last start fetched";
function versionSourceText(source) {
	if (source === "registry-today") return REGISTRY_TODAY_TEXT;
	if (source === "cache") return "from the npx cache";
	if (source === "lock") return "from the lock file";
	if (source === "declared") return "pinned in the launch command";
	return source;
}
// src/components/package-drawer.tsx
function PackageDrawer({ pkg, changes, timeZone, onClose }) {
	const signals = Object.entries(pkg.signals ?? {}).sort(([a], [b]) => a.localeCompare(b));
	return /* @__PURE__ */ jsxs("section", {
		className: "sv-drawer",
		"aria-label": `Details of ${pkg.name}`,
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "sv-section-head",
				children: [/* @__PURE__ */ jsxs("h3", {
					className: "sv-h3",
					children: [
						/* @__PURE__ */ jsx(OutsideText, {
							value: pkg.name,
							max: 200
						}),
						" ",
						/* @__PURE__ */ jsx("span", {
							className: "sv-count",
							children: pkg.version
						})
					]
				}), /* @__PURE__ */ jsx("button", {
					type: "button",
					className: "sv-btn sv-btn-small",
					onClick: onClose,
					children: "Close details"
				})]
			}),
			/* @__PURE__ */ jsxs("dl", {
				className: "sv-kv",
				children: [
					/* @__PURE__ */ jsx("dt", { children: "State" }),
					/* @__PURE__ */ jsxs("dd", { children: [
						/* @__PURE__ */ jsx(StateChip, { state: pkg.state }),
						" ",
						lookOf(pkg.state).meaning
					] }),
					/* @__PURE__ */ jsx("dt", { children: "Rule" }),
					/* @__PURE__ */ jsx("dd", { children: /* @__PURE__ */ jsx(OutsideText, { value: pkg.reason }) }),
					/* @__PURE__ */ jsx("dt", { children: "Version" }),
					/* @__PURE__ */ jsxs("dd", { children: [
						pkg.version,
						", ",
						versionSourceText(pkg.versionSource)
					] }),
					/* @__PURE__ */ jsx("dt", { children: "Since last round" }),
					/* @__PURE__ */ jsx("dd", { children: changes.length ? changes.map((c) => `${kindText(c.kind)}${c.from || c.to ? ` (${c.from ?? "none"} to ${c.to ?? "none"})` : ""}`).join(", ") : "No change" })
				]
			}),
			/* @__PURE__ */ jsx("h4", {
				className: "sv-h3",
				style: { marginTop: 16 },
				children: "Signals"
			}),
			/* @__PURE__ */ jsx("ul", {
				className: "sv-list",
				children: signals.map(([name, s]) => /* @__PURE__ */ jsxs("li", { children: [
					/* @__PURE__ */ jsx("strong", { children: name }),
					" ",
					s.available ? /* @__PURE__ */ jsx("span", {
						className: "sv-chip",
						children: "read"
					}) : /* @__PURE__ */ jsx("span", {
						className: "sv-chip sv-chip-Restless",
						children: "unavailable"
					}),
					!s.available && s.reason ? /* @__PURE__ */ jsxs("span", {
						className: "sv-note",
						children: [" ", /* @__PURE__ */ jsx(OutsideText, {
							value: s.reason,
							max: 200
						})]
					}) : null,
					/* @__PURE__ */ jsx("div", {
						className: "sv-proof",
						children: /* @__PURE__ */ jsx(SourceTime, {
							source: s.source,
							fetchedAt: s.fetchedAt,
							timeZone
						})
					})
				] }, name))
			})
		]
	});
}
// src/components/workspace-panel.tsx
function WorkspacePanel({ target }) {
	const view = workspaceView(target);
	return /* @__PURE__ */ jsxs("div", {
		className: "sv-two",
		"aria-label": "What the Workspace target watches",
		children: [/* @__PURE__ */ jsxs("div", {
			className: "sv-box",
			children: [
				/* @__PURE__ */ jsxs("h3", {
					className: "sv-box-head",
					children: ["Watched as npm packages ", /* @__PURE__ */ jsx("span", {
						className: "sv-count",
						children: view.watched.length
					})]
				}),
				view.watched.length ? /* @__PURE__ */ jsx("ul", {
					className: "sv-list",
					children: view.watched.map((w) => /* @__PURE__ */ jsxs("li", { children: [
						/* @__PURE__ */ jsxs("div", {
							className: "sv-entry-top",
							children: [
								/* @__PURE__ */ jsx("span", {
									className: "sv-entry-pkg",
									children: /* @__PURE__ */ jsx(OutsideText, {
										value: w.name,
										max: 200
									})
								}),
								/* @__PURE__ */ jsx("span", {
									className: "sv-mono",
									children: w.version
								}),
								/* @__PURE__ */ jsx(StateChip, { state: w.state })
							]
						}),
						/* @__PURE__ */ jsxs("div", {
							className: "sv-note",
							children: ["Started by ", w.usedBy.length ? w.usedBy.join(", ") : "an unknown server"]
						}),
						w.versionSource === "registry-today" ? /* @__PURE__ */ jsx("div", {
							className: "sv-note",
							children: REGISTRY_TODAY_TEXT
						}) : null
					] }, w.name))
				}) : /* @__PURE__ */ jsx("p", {
					className: "sv-note",
					children: "No MCP server or Crew app on this machine starts through npx or npm exec, so there is nothing to scan here."
				}),
				view.unresolved.length ? /* @__PURE__ */ jsxs("p", {
					className: "sv-note",
					children: [
						"Not scanned, no exact version found: ",
						view.unresolved.map((u) => u.name).join(", "),
						"."
					]
				}) : null
			]
		}), /* @__PURE__ */ jsxs("div", {
			className: "sv-box",
			children: [/* @__PURE__ */ jsxs("h3", {
				className: "sv-box-head",
				children: ["Not an npm package, not scanned ", /* @__PURE__ */ jsx("span", {
					className: "sv-count",
					children: view.notNpm.length
				})]
			}), view.notNpm.length ? /* @__PURE__ */ jsx("div", {
				className: "sv-table-wrap",
				children: /* @__PURE__ */ jsxs("table", {
					className: "sv-table",
					children: [/* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsxs("tr", { children: [
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "Server"
						}),
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "Started with"
						}),
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "Found in"
						})
					] }) }), /* @__PURE__ */ jsx("tbody", { children: view.notNpm.map((n) => /* @__PURE__ */ jsxs("tr", { children: [
						/* @__PURE__ */ jsx("td", { children: /* @__PURE__ */ jsx(OutsideText, {
							value: n.server,
							max: 80
						}) }),
						/* @__PURE__ */ jsx("td", {
							className: "sv-mono",
							children: n.launcher
						}),
						/* @__PURE__ */ jsx("td", { children: n.where })
					] }, `${n.where}/${n.server}`)) })]
				})
			}) : /* @__PURE__ */ jsx("p", {
				className: "sv-note",
				children: "Every server found starts through npm."
			})]
		})]
	});
}
// src/components/graves-section.tsx
function GravesSection({ targets, changes, demo, timeZone, olderShown = false }) {
	const [tab, setTab] = useState(0);
	const [selected, setSelected] = useState(null);
	const target = targets[Math.min(tab, targets.length - 1)];
	const sorted = target ? [...target.packages].sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || a.name.localeCompare(b.name)) : [];
	const pkg = sorted.find((p) => p.name === selected) ?? null;
	return /* @__PURE__ */ jsxs("section", {
		className: "sv-section",
		"aria-labelledby": "sv-graves",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "sv-section-head",
				children: [/* @__PURE__ */ jsx("h2", {
					className: "sv-h2",
					id: "sv-graves",
					children: "The graves"
				}), demo ? /* @__PURE__ */ jsx(DemoTag, {}) : null]
			}),
			olderShown ? /* @__PURE__ */ jsx("p", {
				className: "sv-note",
				children: "This shows the latest round, not the earlier night picked above."
			}) : null,
			!targets.length ? /* @__PURE__ */ jsx("div", {
				className: "sv-empty",
				children: /* @__PURE__ */ jsx("p", { children: "No graves yet. Nothing has been scanned, so the churchyard is empty." })
			}) : /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx("div", {
				className: "sv-tabs",
				role: "tablist",
				"aria-label": "Targets",
				children: targets.map((t, i) => /* @__PURE__ */ jsxs("button", {
					type: "button",
					role: "tab",
					id: `sv-tab-${t.id}`,
					"aria-selected": i === tab,
					"aria-controls": "sv-tabpanel",
					tabIndex: i === tab ? 0 : -1,
					onKeyDown: (e) => {
						const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
						if (!step) return;
						e.preventDefault();
						const next = (i + step + targets.length) % targets.length;
						setTab(next);
						setSelected(null);
						document.getElementById(`sv-tab-${targets[next].id}`)?.focus();
					},
					className: "sv-tab",
					onClick: () => {
						setTab(i);
						setSelected(null);
					},
					children: [
						t.kind === "workspace" ? "Workspace" : /* @__PURE__ */ jsx(OutsideText, {
							value: t.label,
							max: 500
						}),
						" ",
						/* @__PURE__ */ jsx("span", {
							className: "sv-count",
							children: t.status === "ok" ? t.packages.length : "unavailable"
						})
					]
				}, t.id))
			}), /* @__PURE__ */ jsx("div", {
				role: "tabpanel",
				id: "sv-tabpanel",
				"aria-labelledby": target ? `sv-tab-${target.id}` : void 0,
				children: target.status !== "ok" ? /* @__PURE__ */ jsxs("div", {
					className: "sv-empty",
					children: [/* @__PURE__ */ jsxs("p", { children: [
						target.kind === "workspace" ? "The Workspace" : /* @__PURE__ */ jsx(OutsideText, {
							value: target.label,
							max: 500
						}),
						" could not be read in the last round. It is shown as unavailable, not as fine. Reason: ",
						/* @__PURE__ */ jsx(OutsideText, {
							value: bareReason(target.reason),
							max: 500
						}),
						"."
					] }), /* @__PURE__ */ jsx("p", { children: unreadableAdvice(target.reasonKind) })]
				}) : /* @__PURE__ */ jsxs(Fragment, { children: [
					target.kind === "workspace" ? /* @__PURE__ */ jsx(WorkspacePanel, { target }) : null,
					sorted.length ? /* @__PURE__ */ jsx("div", {
						className: "sv-graves",
						style: { marginTop: target.kind === "workspace" ? 16 : 0 },
						children: sorted.map((p) => /* @__PURE__ */ jsx(Grave, {
							pkg: p,
							selected: p.name === selected,
							onSelect: () => setSelected(p.name === selected ? null : p.name)
						}, p.name))
					}) : target.kind === "workspace" ? null : /* @__PURE__ */ jsx("div", {
						className: "sv-empty",
						children: /* @__PURE__ */ jsx("p", { children: "This repository has no npm dependencies to watch." })
					}),
					pkg ? /* @__PURE__ */ jsx(PackageDrawer, {
						pkg,
						changes: changes.filter((c) => c.target === target.id && c.package === pkg.name),
						timeZone,
						onClose: () => setSelected(null)
					}) : null
				] })
			})] })
		]
	});
}
// src/components/night-log-section.tsx
function NightLogSection({ entries, nights, demo, timeZone }) {
	const newest = [...entries].reverse().slice(0, 60);
	const missed = nights.filter((n) => n.missed).map((n) => n.night);
	return /* @__PURE__ */ jsxs("section", {
		className: "sv-section",
		"aria-labelledby": "sv-log",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "sv-section-head",
				children: [/* @__PURE__ */ jsx("h2", {
					className: "sv-h2",
					id: "sv-log",
					children: "Night log"
				}), demo ? /* @__PURE__ */ jsx(DemoTag, {}) : null]
			}),
			missed.length ? /* @__PURE__ */ jsxs("p", {
				className: "sv-note",
				children: [
					"Missed nights, with no round at all: ",
					missed.join(", "),
					"."
				]
			}) : null,
			!newest.length ? /* @__PURE__ */ jsx("div", {
				className: "sv-empty",
				children: /* @__PURE__ */ jsx("p", { children: "The night log is blank. The night has not happened yet." })
			}) : /* @__PURE__ */ jsx("ul", {
				className: "sv-list sv-log",
				children: newest.map((e, i) => /* @__PURE__ */ jsxs("li", {
					className: e.level === "info" ? void 0 : `sv-level-${e.level}`,
					children: [
						/* @__PURE__ */ jsx(Icon, { name: e.level === "error" ? "TriangleAlert" : e.level === "warn" ? "TriangleAlert" : "Info" }),
						/* @__PURE__ */ jsx("time", {
							dateTime: e.at,
							children: formatTime(e.at, timeZone)
						}),
						/* @__PURE__ */ jsxs("span", { children: [e.level === "info" ? null : /* @__PURE__ */ jsx("strong", { children: e.level === "error" ? "Error: " : "Warning: " }), /* @__PURE__ */ jsx(OutsideText, {
							value: e.text,
							max: 400
						})] })
					]
				}, `${e.at}-${i}`))
			})
		]
	});
}
// src/components/replay-run.tsx
var REPLAY_LABEL = "Recorded registry history. Reconstructed from public reports. Not a live scan.";
var JUDGE_WARNING = "This wakes the Judge once. It is a model call and uses credits. Nothing else is started.";
var STORED_NOTE = "A stored Brief, written in advance in the Judge's format. The Judge did not write it. The Writer checked it with the same checks as a real Brief.";
var POLL_MS = 5e3;
var POLL_GAVE_UP = `The Writer did not answer 5 times in a row, so the page stopped asking where the Judge is.`;
function Side({ title, snap, timeZone }) {
	const p = snap.targets[0]?.packages[0];
	if (!p) return null;
	return /* @__PURE__ */ jsxs("div", {
		className: "sv-box",
		children: [
			/* @__PURE__ */ jsx("h5", {
				className: "sv-h3",
				children: title
			}),
			/* @__PURE__ */ jsxs("p", { children: [
				/* @__PURE__ */ jsx("strong", { children: /* @__PURE__ */ jsx(OutsideText, {
					value: p.name,
					max: 200
				}) }),
				" ",
				/* @__PURE__ */ jsx("span", {
					className: "sv-mono",
					children: /* @__PURE__ */ jsx(OutsideText, {
						value: p.version,
						max: 80
					})
				}),
				" ",
				/* @__PURE__ */ jsx(StateChip, { state: p.state })
			] }),
			/* @__PURE__ */ jsxs("p", {
				className: "sv-note",
				children: ["Sexton's reason: ", /* @__PURE__ */ jsx(OutsideText, {
					value: p.reason,
					max: 300
				})]
			}),
			/* @__PURE__ */ jsxs("p", {
				className: "sv-meta",
				children: ["Recorded at ", /* @__PURE__ */ jsx("time", {
					dateTime: snap.round.startedAt,
					children: formatTime(snap.round.startedAt, timeZone)
				})]
			})
		]
	});
}
function CheckedBrief({ brief, run, timeZone, note }) {
	const entries = brief.entries;
	return /* @__PURE__ */ jsxs("div", { children: [
		/* @__PURE__ */ jsx("p", {
			className: "sv-meta",
			children: note
		}),
		/* @__PURE__ */ jsx("p", { children: /* @__PURE__ */ jsx(OutsideText, {
			value: brief.summary,
			max: 500
		}) }),
		entries.map((e) => /* @__PURE__ */ jsx(BriefEntryCard, {
			entry: {
				...e,
				target: run.before.targets[0]?.label ?? e.target
			},
			timeZone
		}, e.changeId)),
		brief.notes && brief.notes.length ? /* @__PURE__ */ jsx("ul", {
			className: "sv-note",
			children: brief.notes.map((n, i) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsx(OutsideText, {
				value: n,
				max: 300
			}) }, i))
		}) : null
	] });
}
function ReplayRunView({ run: first, api, onClose }) {
	const timeZone = "UTC";
	const [run, setRun] = useState(first);
	const [confirming, setConfirming] = useState(false);
	const [problem, setProblem] = useState(null);
	const [misses, setMisses] = useState(0);
	const material = new Set(run.material);
	const waiting = run.judge.state === "asked" || run.judge.state === "reading";
	useEffect(() => {
		if (!waiting || misses >= 5) return;
		const timer = setTimeout(async () => {
			try {
				setRun(await api.replayRun(run.slug, run.runId));
				setMisses(0);
			} catch {
				setMisses((m) => m + 1);
			}
		}, POLL_MS);
		return () => clearTimeout(timer);
	}, [
		api,
		run,
		waiting,
		misses
	]);
	async function askJudge() {
		setProblem(null);
		try {
			const res = await api.askJudgeForReplay(run.slug, run.runId);
			if (!res.started && res.reason) setProblem(res.reason);
			setRun(await api.replayRun(run.slug, run.runId));
		} catch (err) {
			setProblem(err instanceof ApiError ? err.message : "The Writer could not answer.");
		}
		setConfirming(false);
	}
	return /* @__PURE__ */ jsxs("article", {
		className: "sv-box",
		"aria-label": `${run.title}, run through the real pipeline`,
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "sv-section-head",
				children: [/* @__PURE__ */ jsx("h3", {
					className: "sv-h3",
					children: /* @__PURE__ */ jsx(OutsideText, {
						value: run.title,
						max: 200
					})
				}), /* @__PURE__ */ jsx("button", {
					type: "button",
					className: "sv-btn sv-btn-small",
					onClick: onClose,
					children: "Close the replay"
				})]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "sv-meta",
				children: REPLAY_LABEL
			}),
			/* @__PURE__ */ jsx("h4", {
				className: "sv-h3",
				children: "The two snapshots"
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "sv-replays",
				children: [/* @__PURE__ */ jsx(Side, {
					title: "Before",
					snap: run.before,
					timeZone
				}), /* @__PURE__ */ jsx(Side, {
					title: "After",
					snap: run.after,
					timeZone
				})]
			}),
			run.gapMinutes !== null ? /* @__PURE__ */ jsxs("p", { children: [
				"From the first bad signal to the public advisory: ",
				/* @__PURE__ */ jsxs("strong", { children: [run.gapMinutes, " minutes"] }),
				"."
			] }) : null,
			/* @__PURE__ */ jsx("h4", {
				className: "sv-h3",
				children: "What the diff and the gate found"
			}),
			/* @__PURE__ */ jsx("div", {
				className: "sv-table-wrap",
				children: /* @__PURE__ */ jsxs("table", {
					className: "sv-table",
					children: [/* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsxs("tr", { children: [
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "Change"
						}),
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "From"
						}),
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "To"
						}),
						/* @__PURE__ */ jsx("th", {
							scope: "col",
							children: "Sent to the Judge"
						})
					] }) }), /* @__PURE__ */ jsx("tbody", { children: run.changes.map((c) => /* @__PURE__ */ jsxs("tr", { children: [
						/* @__PURE__ */ jsx("td", { children: kindText(c.kind) }),
						/* @__PURE__ */ jsx("td", {
							className: "sv-mono",
							children: /* @__PURE__ */ jsx(OutsideText, {
								value: c.from ?? "none",
								max: 80
							})
						}),
						/* @__PURE__ */ jsx("td", {
							className: "sv-mono",
							children: /* @__PURE__ */ jsx(OutsideText, {
								value: c.to ?? "none",
								max: 80
							})
						}),
						/* @__PURE__ */ jsx("td", { children: material.has(c.id) ? "Yes, material" : "No, not material" })
					] }, c.id)) })]
				})
			}),
			run.afterwards && run.afterwards.length ? /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx("h4", {
				className: "sv-h3",
				children: "What the recorded history shows next"
			}), run.afterwards.map((a) => /* @__PURE__ */ jsxs("p", {
				className: "sv-note",
				children: [
					/* @__PURE__ */ jsx("time", {
						dateTime: a.at,
						children: formatTime(a.at, timeZone)
					}),
					": ",
					/* @__PURE__ */ jsx(OutsideText, {
						value: a.happened,
						max: 500
					}),
					" ",
					/* @__PURE__ */ jsx(OutsideText, {
						value: a.shows,
						max: 500
					})
				]
			}, a.at))] }) : null,
			/* @__PURE__ */ jsx("h4", {
				className: "sv-h3",
				children: "The Brief, after the Brief checks"
			}),
			/* @__PURE__ */ jsx(CheckedBrief, {
				brief: run.brief,
				run,
				timeZone,
				note: STORED_NOTE
			}),
			/* @__PURE__ */ jsx("h4", {
				className: "sv-h3",
				children: "Run it with the Judge"
			}),
			run.judge.state === "not asked" ? confirming ? /* @__PURE__ */ jsxs("div", {
				className: "sv-step-nav",
				role: "group",
				"aria-label": "Wake the Judge",
				children: [
					/* @__PURE__ */ jsx("p", {
						className: "sv-note",
						children: JUDGE_WARNING
					}),
					/* @__PURE__ */ jsx("button", {
						type: "button",
						className: "sv-btn sv-btn-small",
						onClick: askJudge,
						children: "Wake the Judge once"
					}),
					/* @__PURE__ */ jsx("button", {
						type: "button",
						className: "sv-btn sv-btn-small",
						onClick: () => setConfirming(false),
						children: "Do not wake it"
					})
				]
			}) : /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx("p", {
				className: "sv-note",
				children: JUDGE_WARNING
			}), /* @__PURE__ */ jsx("button", {
				type: "button",
				className: "sv-btn sv-btn-small",
				onClick: () => setConfirming(true),
				children: "Run it with the Judge"
			})] }) : null,
			waiting ? /* @__PURE__ */ jsx("p", {
				role: "status",
				children: run.judge.state === "asked" ? "The Judge was asked. The rounds job wakes it." : `The Judge is reading, since ${formatTime(run.judge.wokenAt, timeZone)}.`
			}) : null,
			waiting && misses >= 5 ? /* @__PURE__ */ jsxs("div", {
				role: "alert",
				children: [/* @__PURE__ */ jsx("p", {
					className: "sv-level-error",
					children: POLL_GAVE_UP
				}), /* @__PURE__ */ jsx("button", {
					type: "button",
					className: "sv-btn sv-btn-small",
					onClick: () => setMisses(0),
					children: "Ask the Writer again"
				})]
			}) : null,
			run.judge.state === "failed" ? /* @__PURE__ */ jsx("p", {
				className: "sv-level-error",
				children: "The Judge could not be started."
			}) : null,
			run.judge.brief ? /* @__PURE__ */ jsx(CheckedBrief, {
				brief: run.judge.brief,
				run,
				timeZone,
				note: run.judge.state === "judged" ? "Written by the Judge. The Writer checked it with the same checks as a real Brief." : "The Judge gave no Brief that passed the checks."
			}) : null,
			problem ? /* @__PURE__ */ jsx("p", {
				className: "sv-level-error",
				children: problem
			}) : null
		]
	});
}
// src/components/replay-view.tsx
var RECONSTRUCTED = REPLAY_LABEL;
function ReplayView({ file, onClose }) {
	const [step, setStep] = useState(0);
	const r = file.replay;
	const s = r.steps[step];
	return /* @__PURE__ */ jsxs("article", {
		className: "sv-box",
		"aria-label": r.title,
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "sv-section-head",
				children: [/* @__PURE__ */ jsx("h3", {
					className: "sv-h3",
					children: r.title
				}), /* @__PURE__ */ jsx("button", {
					type: "button",
					className: "sv-btn sv-btn-small",
					onClick: onClose,
					children: "Close the replay"
				})]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "sv-meta",
				children: RECONSTRUCTED
			}),
			/* @__PURE__ */ jsx("p", { children: /* @__PURE__ */ jsx(OutsideText, {
				value: r.summary,
				max: 2e3
			}) }),
			s ? /* @__PURE__ */ jsxs("div", {
				className: "sv-step",
				"aria-live": "polite",
				children: [
					/* @__PURE__ */ jsxs("p", {
						className: "sv-meta",
						children: [
							"Step ",
							step + 1,
							" of ",
							r.steps.length
						]
					}),
					/* @__PURE__ */ jsx("h4", {
						className: "sv-h3",
						children: s.title
					}),
					/* @__PURE__ */ jsxs("p", { children: [/* @__PURE__ */ jsx("strong", { children: "What happened. " }), /* @__PURE__ */ jsx(OutsideText, {
						value: s.happened,
						max: 2e3
					})] }),
					/* @__PURE__ */ jsxs("p", { children: [/* @__PURE__ */ jsx("strong", { children: "What Sexton shows. " }), /* @__PURE__ */ jsx(OutsideText, {
						value: s.shows,
						max: 2e3
					})] }),
					/* @__PURE__ */ jsxs("div", {
						className: "sv-step-nav",
						children: [/* @__PURE__ */ jsx("button", {
							type: "button",
							className: "sv-btn sv-btn-small",
							disabled: step === 0,
							onClick: () => setStep(step - 1),
							children: "Previous step"
						}), /* @__PURE__ */ jsx("button", {
							type: "button",
							className: "sv-btn sv-btn-small",
							disabled: step === r.steps.length - 1,
							onClick: () => setStep(step + 1),
							children: "Next step"
						})]
					})
				]
			}) : null,
			/* @__PURE__ */ jsxs("p", {
				style: { marginTop: 12 },
				children: [/* @__PURE__ */ jsx("strong", { children: "Why it matters. " }), /* @__PURE__ */ jsx(OutsideText, {
					value: r.why,
					max: 2e3
				})]
			}),
			/* @__PURE__ */ jsx("h4", {
				className: "sv-h3",
				children: "Sources"
			}),
			/* @__PURE__ */ jsx("ul", { children: r.sources.map((src) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsx("a", {
				href: src.url,
				target: "_blank",
				rel: "noreferrer noopener",
				children: /* @__PURE__ */ jsx(OutsideText, {
					value: src.label,
					max: 200
				})
			}) }, src.url)) })
		]
	});
}
// src/components/replays-section.tsx
function ReplaysSection({ replays, api }) {
	const [story, setStory] = useState(null);
	const [run, setRun] = useState(null);
	const [busy, setBusy] = useState(null);
	const [problem, setProblem] = useState(null);
	return /* @__PURE__ */ jsxs("section", {
		className: "sv-section",
		"aria-labelledby": "sv-replays",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "sv-section-head",
				children: [/* @__PURE__ */ jsx("h2", {
					className: "sv-h2",
					id: "sv-replays",
					children: "Replays"
				}), /* @__PURE__ */ jsx("p", {
					className: "sv-meta",
					children: REPLAY_LABEL
				})]
			}),
			run ? /* @__PURE__ */ jsx(ReplayRunView, {
				run,
				api,
				onClose: () => setRun(null)
			}) : null,
			story ? /* @__PURE__ */ jsx(ReplayView, {
				file: story,
				onClose: () => setStory(null)
			}) : null,
			story || run ? null : /* @__PURE__ */ jsx("div", {
				className: "sv-replays",
				children: replays.map((r) => /* @__PURE__ */ jsxs("div", {
					className: "sv-box",
					children: [
						/* @__PURE__ */ jsx("h3", {
							className: "sv-h3",
							children: r.title
						}),
						/* @__PURE__ */ jsx("p", {
							className: "sv-note",
							children: "Runs the recorded snapshots through the same diff, gate and Brief checks as a real round. No network call and no model call."
						}),
						/* @__PURE__ */ jsxs("div", {
							className: "sv-step-nav",
							children: [/* @__PURE__ */ jsx("button", {
								type: "button",
								className: "sv-btn sv-btn-small",
								disabled: busy !== null,
								onClick: async () => {
									setProblem(null);
									setBusy(r.slug);
									try {
										setRun(await api.runReplay(r.slug));
									} catch (err) {
										setProblem(err instanceof ApiError ? err.message : "The replay could not run.");
									}
									setBusy(null);
								},
								children: busy === r.slug ? "Replaying the night" : `Replay this night: ${r.slug}`
							}), /* @__PURE__ */ jsxs("button", {
								type: "button",
								className: "sv-btn sv-btn-small",
								onClick: async () => {
									setProblem(null);
									try {
										setStory(await api.replay(r.slug));
									} catch {
										setProblem("The replay file could not be read.");
									}
								},
								children: [
									"Read the ",
									r.slug,
									" story step by step"
								]
							})]
						})
					]
				}, r.slug))
			}),
			problem ? /* @__PURE__ */ jsx("p", {
				className: "sv-level-error",
				children: problem
			}) : null
		]
	});
}
// src/components/settings-section.tsx
function lines(text) {
	return text.split("\n").map((l) => l.trim()).filter(Boolean);
}
var SettingsSection = forwardRef(function SettingsSection({ config, onSave }, headingRef) {
	const [repos, setRepos] = useState(config.repositories.join("\n"));
	const [folders, setFolders] = useState(config.workspaceFolders.join("\n"));
	const [workspace, setWorkspace] = useState(config.workspaceTarget);
	const [demo, setDemo] = useState(config.demoMode);
	const [hour, setHour] = useState(config.hour);
	const [zone, setZone] = useState(config.timezone);
	const [command, setCommand] = useState(config.sexton.command);
	const [errors, setErrors] = useState([]);
	const [saved, setSaved] = useState(false);
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		setRepos(config.repositories.join("\n"));
		setFolders(config.workspaceFolders.join("\n"));
		setWorkspace(config.workspaceTarget);
		setDemo(config.demoMode);
		setHour(config.hour);
		setZone(config.timezone);
		setCommand(config.sexton.command);
	}, [config]);
	return /* @__PURE__ */ jsxs("section", {
		className: "sv-section",
		"aria-labelledby": "sv-settings",
		children: [/* @__PURE__ */ jsxs("div", {
			className: "sv-section-head",
			children: [/* @__PURE__ */ jsx("h2", {
				className: "sv-h2",
				id: "sv-settings",
				ref: headingRef,
				tabIndex: -1,
				children: "Settings"
			}), /* @__PURE__ */ jsx("p", {
				className: "sv-meta",
				children: "No token or password belongs here."
			})]
		}), /* @__PURE__ */ jsxs("form", {
			className: "sv-form",
			onSubmit: async (event) => {
				event.preventDefault();
				setBusy(true);
				setSaved(false);
				const problems = await onSave({
					demoMode: demo,
					repositories: lines(repos),
					workspaceTarget: workspace,
					workspaceFolders: lines(folders),
					hour,
					timezone: zone.trim(),
					sexton: { command: command.trim() }
				});
				setBusy(false);
				setErrors(problems ?? []);
				setSaved(!problems || !problems.length);
			},
			children: [
				/* @__PURE__ */ jsxs("div", {
					className: "sv-field sv-check",
					children: [/* @__PURE__ */ jsx("input", {
						id: "sv-demo",
						type: "checkbox",
						checked: demo,
						onChange: (e) => setDemo(e.target.checked)
					}), /* @__PURE__ */ jsx("label", {
						htmlFor: "sv-demo",
						children: "Demo mode (seeded data, no network call, no model call)"
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "sv-field sv-check",
					children: [/* @__PURE__ */ jsx("input", {
						id: "sv-ws",
						type: "checkbox",
						checked: workspace,
						onChange: (e) => setWorkspace(e.target.checked)
					}), /* @__PURE__ */ jsx("label", {
						htmlFor: "sv-ws",
						children: "Watch the Workspace target (npm packages behind MCP servers and Crew apps)"
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "sv-field",
					children: [/* @__PURE__ */ jsx("label", {
						htmlFor: "sv-repos",
						children: "GitHub repositories, one address per line (at most 20)"
					}), /* @__PURE__ */ jsx("textarea", {
						id: "sv-repos",
						value: repos,
						onChange: (e) => setRepos(e.target.value),
						placeholder: "https://github.com/owner/name",
						spellCheck: false
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "sv-field",
					children: [/* @__PURE__ */ jsx("label", {
						htmlFor: "sv-folders",
						children: "Workspace folders with their own MCP file, one path per line"
					}), /* @__PURE__ */ jsx("textarea", {
						id: "sv-folders",
						value: folders,
						onChange: (e) => setFolders(e.target.value),
						spellCheck: false
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "sv-field",
					children: [/* @__PURE__ */ jsx("label", {
						htmlFor: "sv-hour",
						children: "Morning rounds at"
					}), /* @__PURE__ */ jsx("select", {
						id: "sv-hour",
						value: hour,
						onChange: (e) => setHour(Number(e.target.value)),
						children: Array.from({ length: 24 }, (_, h) => /* @__PURE__ */ jsxs("option", {
							value: h,
							children: [String(h).padStart(2, "0"), ":00"]
						}, h))
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "sv-field",
					children: [/* @__PURE__ */ jsx("label", {
						htmlFor: "sv-zone",
						children: "Time zone"
					}), /* @__PURE__ */ jsx("input", {
						id: "sv-zone",
						value: zone,
						onChange: (e) => setZone(e.target.value),
						spellCheck: false
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "sv-field",
					style: { gridColumn: "1 / -1" },
					children: [/* @__PURE__ */ jsx("label", {
						htmlFor: "sv-cmd",
						children: "Sexton command"
					}), /* @__PURE__ */ jsx("input", {
						id: "sv-cmd",
						value: command,
						onChange: (e) => setCommand(e.target.value),
						spellCheck: false
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					style: {
						gridColumn: "1 / -1",
						display: "flex",
						gap: 12,
						alignItems: "center",
						flexWrap: "wrap"
					},
					children: [/* @__PURE__ */ jsx("button", {
						type: "submit",
						className: "sv-btn",
						disabled: busy,
						children: busy ? "Saving" : "Save settings"
					}), /* @__PURE__ */ jsx("span", {
						role: "status",
						className: "sv-note",
						children: saved ? "Saved." : ""
					})]
				}),
				errors.length ? /* @__PURE__ */ jsx("ul", {
					className: "sv-errors",
					style: { gridColumn: "1 / -1" },
					role: "alert",
					children: errors.map((e, i) => /* @__PURE__ */ jsx("li", { children: e }, i))
				}) : null
			]
		})]
	});
});
// src/components/vigil-page.tsx
var REFRESH_MS = 5e3;
function VigilPage({ api, now = () => /* @__PURE__ */ new Date() }) {
	const [doc, setDoc] = useState(null);
	const [problem, setProblem] = useState(null);
	const [busy, setBusy] = useState(false);
	const [runNote, setRunNote] = useState(null);
	const [demoRound, setDemoRound] = useState(null);
	const [picked, setPicked] = useState(null);
	const briefHeading = useRef(null);
	const settingsHeading = useRef(null);
	const waitingFor = useRef(void 0);
	const load = useCallback(async () => {
		try {
			const next = await api.state();
			setDoc(next);
			setProblem(null);
			return next;
		} catch (err) {
			setProblem(err instanceof ApiError ? err.message : "The Writer could not be reached. Is the app enabled?");
			return null;
		}
	}, [api]);
	useEffect(() => {
		load();
	}, [load]);
	useEffect(() => {
		const waitingOnGateway = typeof doc?.requested === "object" && !!doc.requested.reason;
		if (!doc || doc.demo || waitingOnGateway || !doc.running && !doc.requested && waitingFor.current === void 0) return;
		const timer = setTimeout(async () => {
			const next = await load();
			const latest = next?.history?.[0]?.id ?? null;
			if (next && !next.running && !next.requested && waitingFor.current !== void 0 && latest !== waitingFor.current) {
				waitingFor.current = void 0;
				setRunNote(null);
				setPicked(null);
				briefHeading.current?.focus();
			}
		}, REFRESH_MS);
		return () => clearTimeout(timer);
	}, [doc, load]);
	const tz = doc?.config.timezone ?? "UTC";
	const history = doc?.history ?? [];
	const nights = useMemo(() => doc && !doc.demo ? nightRows(history, now(), tz, doc.config.hour) : [], [
		doc,
		history,
		tz,
		now
	]);
	const firstNight = !doc?.demo && (history.length <= 1 || doc?.brief?.kind === "first-look");
	const stale = doc && !doc.demo ? staleNotice(history, now()) : null;
	const run = runView({
		demo: !!doc?.demo,
		running: doc?.running,
		requested: doc?.requested,
		busy,
		timeZone: tz
	});
	const lastFailed = !doc?.demo && doc?.round?.status === "failed";
	const closedNight = !doc?.demo ? history.find((r) => r.closed && r.night === history[0]?.night) ?? null : null;
	const failLine = lastFailed ? [...doc?.nightlog ?? []].reverse().find((e) => e.level === "error" && e.roundId === doc?.round?.id)?.text : null;
	async function pressRun() {
		setBusy(true);
		setRunNote(null);
		try {
			const res = await api.requestRounds();
			if (res.demo && res.round) {
				setDemoRound(res.round);
				briefHeading.current?.focus();
			} else {
				waitingFor.current = doc?.history?.[0]?.id ?? null;
				setRunNote(res.started ? "The rounds were started. The new Brief appears here when they end." : res.reason ?? "The rounds were asked for.");
				await load();
			}
		} catch (err) {
			setRunNote(err instanceof ApiError ? err.message : "The rounds could not be asked for.");
		} finally {
			setBusy(false);
		}
	}
	async function save(update) {
		try {
			await api.saveConfig(update);
			setDemoRound(null);
			setPicked(null);
			await load();
			return null;
		} catch (err) {
			return err instanceof ApiError && err.errors.length ? err.errors : [err instanceof Error ? err.message : "The settings could not be saved."];
		}
	}
	const shownBrief = picked?.brief ?? doc?.brief ?? null;
	const focusSettings = () => settingsHeading.current?.focus();
	const names = new Map((doc?.targets ?? []).map((t) => [t.id, t.kind === "workspace" ? "Workspace" : t.label]));
	return /* @__PURE__ */ jsx(TargetNames.Provider, {
		value: names,
		children: /* @__PURE__ */ jsxs("div", {
			className: "sv-root",
			children: [
				/* @__PURE__ */ jsx("style", { children: PALETTE_CSS + STYLES }),
				/* @__PURE__ */ jsxs("header", {
					className: "sv-hero",
					children: [/* @__PURE__ */ jsx("div", {
						className: "sv-moon",
						"aria-hidden": "true"
					}), /* @__PURE__ */ jsxs("div", {
						className: "sv-hero-row",
						children: [/* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsx("h1", {
							className: "sv-title",
							children: "Sexton Vigil"
						}), /* @__PURE__ */ jsx("p", {
							className: "sv-sub",
							children: "A night watch over the npm packages your repositories and your agents run."
						})] }), /* @__PURE__ */ jsxs("div", {
							className: "sv-run",
							children: [/* @__PURE__ */ jsxs("button", {
								type: "button",
								className: "sv-btn sv-btn-primary",
								disabled: run.disabled || !doc || !!doc.configProblem,
								onClick: pressRun,
								children: [/* @__PURE__ */ jsx(Icon, { name: run.disabled ? "Clock" : "Play" }), run.label]
							}), /* @__PURE__ */ jsx("span", {
								className: "sv-run-status",
								role: "status",
								children: runNote ?? run.status ?? ""
							})]
						})]
					})]
				}),
				problem ? /* @__PURE__ */ jsxs("div", {
					className: "sv-banner sv-banner-error",
					role: "alert",
					children: [/* @__PURE__ */ jsx("p", { children: problem }), /* @__PURE__ */ jsx("button", {
						type: "button",
						className: "sv-btn sv-btn-small",
						onClick: () => void load(),
						children: "Try again"
					})]
				}) : null,
				doc?.demo ? /* @__PURE__ */ jsxs("div", {
					className: "sv-banner sv-banner-demo",
					children: [/* @__PURE__ */ jsxs("p", { children: [/* @__PURE__ */ jsx("strong", { children: "Demo data." }), " Everything below is seeded. Nothing here is live, and nothing leaves this machine."] }), /* @__PURE__ */ jsx("button", {
						type: "button",
						className: "sv-btn sv-btn-small",
						onClick: focusSettings,
						children: "Go to the settings to leave Demo mode"
					})]
				}) : null,
				doc?.configProblem ? /* @__PURE__ */ jsxs("div", {
					className: "sv-banner sv-banner-error",
					role: "alert",
					children: [/* @__PURE__ */ jsxs("p", { children: ["The settings could not be read: ", doc.configProblem.join(" ")] }), /* @__PURE__ */ jsx("button", {
						type: "button",
						className: "sv-btn sv-btn-small",
						onClick: focusSettings,
						children: "Go to the settings and save them again"
					})]
				}) : null,
				stale ? /* @__PURE__ */ jsxs("div", {
					className: "sv-banner sv-banner-warn",
					role: "status",
					children: [/* @__PURE__ */ jsx("p", { children: stale }), /* @__PURE__ */ jsx("button", {
						type: "button",
						className: "sv-btn sv-btn-small",
						onClick: pressRun,
						disabled: run.disabled,
						children: run.label
					})]
				}) : null,
				lastFailed ? /* @__PURE__ */ jsxs("div", {
					className: "sv-banner sv-banner-error",
					role: "alert",
					children: [/* @__PURE__ */ jsxs("p", { children: [
						/* @__PURE__ */ jsx("strong", { children: "The last round failed." }),
						" ",
						failLine ?? "The night log has the reason.",
						" Check the Sexton command in the settings, then run the rounds again."
					] }), /* @__PURE__ */ jsx("button", {
						type: "button",
						className: "sv-btn sv-btn-small",
						onClick: pressRun,
						disabled: run.disabled,
						children: run.label
					})]
				}) : null,
				closedNight ? /* @__PURE__ */ jsxs("div", {
					className: "sv-banner sv-banner-warn",
					role: "status",
					children: [/* @__PURE__ */ jsxs("p", { children: [
						/* @__PURE__ */ jsxs("strong", { children: [
							"Night ",
							closedNight.night,
							" could not be read."
						] }),
						" It was tried ",
						closedNight.attempt ?? 3,
						" times on different hours. ",
						closedNight.unreadable?.length ? /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx(OutsideText, {
							value: closedNight.unreadable.join(", "),
							max: 500
						}), " could not be read."] }) : "",
						" No more tries are made tonight, and the next night starts fresh. You can still run the rounds now."
					] }), /* @__PURE__ */ jsx("button", {
						type: "button",
						className: "sv-btn sv-btn-small",
						onClick: pressRun,
						disabled: run.disabled,
						children: run.label
					})]
				}) : null,
				doc && !doc.demo && doc.next && !doc.history?.length ? /* @__PURE__ */ jsxs("div", {
					className: "sv-banner sv-banner-warn",
					children: [/* @__PURE__ */ jsx("p", { children: doc.next }), /* @__PURE__ */ jsx("button", {
						type: "button",
						className: "sv-btn sv-btn-small",
						onClick: doc.next.startsWith("Run") ? pressRun : focusSettings,
						children: doc.next.startsWith("Run") ? run.label : "Go to the settings"
					})]
				}) : null,
				doc?.judging && !doc.demo ? /* @__PURE__ */ jsx("div", {
					className: "sv-banner sv-banner-warn",
					role: "status",
					children: /* @__PURE__ */ jsxs("p", { children: [
						"The Judge is reading the changes of round ",
						doc.judging.roundId,
						", woken ",
						formatTime(doc.judging.wokenAt, tz),
						". The Brief below is from the round before. The changes and the graves are from round ",
						doc.judging.roundId,
						"."
					] })
				}) : null,
				demoRound ? /* @__PURE__ */ jsxs("section", {
					className: "sv-section",
					"aria-labelledby": "sv-demo-round",
					children: [
						/* @__PURE__ */ jsxs("div", {
							className: "sv-section-head",
							children: [/* @__PURE__ */ jsx("h2", {
								className: "sv-h2",
								id: "sv-demo-round",
								children: "A seeded round"
							}), /* @__PURE__ */ jsx("span", {
								className: "sv-demo-tag",
								children: "Demo data"
							})]
						}),
						/* @__PURE__ */ jsx("ol", { children: demoRound.steps.map((s, i) => /* @__PURE__ */ jsxs("li", { children: [
							/* @__PURE__ */ jsxs("time", { children: [s.at, " UTC"] }),
							" ",
							s.text
						] }, i)) }),
						/* @__PURE__ */ jsx("button", {
							type: "button",
							className: "sv-btn sv-btn-small",
							onClick: () => setDemoRound(null),
							children: "Close the seeded round"
						})
					]
				}) : null,
				doc ? /* @__PURE__ */ jsxs(Fragment, { children: [
					/* @__PURE__ */ jsx(BriefSection, {
						ref: briefHeading,
						brief: shownBrief,
						demo: doc.demo,
						timeZone: tz,
						nights,
						shownRound: picked?.round.id ?? shownBrief?.roundId ?? null,
						onPickRound: async (round) => {
							if (round.id === doc.brief?.roundId) {
								setPicked(null);
								return;
							}
							try {
								const res = await api.roundBrief(round.id);
								setPicked({
									round,
									brief: res.brief
								});
							} catch {
								setPicked(null);
							}
						},
						emptyAction: doc.demo ? null : {
							label: run.label,
							onPress: pressRun
						}
					}),
					doc.brief ? /* @__PURE__ */ jsx(FoolBox, { api }) : null,
					/* @__PURE__ */ jsx(ChangesSection, {
						doc: doc.changes ?? { changes: [] },
						targets: doc.targets ?? [],
						demo: doc.demo,
						firstNight,
						olderShown: !!picked,
						timeZone: tz
					}),
					/* @__PURE__ */ jsx(KeepQuiet, {
						api,
						doc,
						timeZone: tz,
						onChanged: load
					}),
					/* @__PURE__ */ jsx(GravesSection, {
						targets: doc.targets ?? [],
						changes: doc.changes?.changes ?? [],
						demo: doc.demo,
						timeZone: tz,
						olderShown: !!picked
					}),
					/* @__PURE__ */ jsx(NightLogSection, {
						entries: doc.nightlog ?? [],
						nights,
						demo: doc.demo,
						timeZone: tz
					}),
					/* @__PURE__ */ jsx(ReplaysSection, {
						replays: doc.replays ?? [],
						api
					}),
					/* @__PURE__ */ jsx(SettingsSection, {
						ref: settingsHeading,
						config: doc.config,
						onSave: save
					})
				] }) : !problem ? /* @__PURE__ */ jsx("p", {
					className: "sv-note",
					role: "status",
					children: "Reading the night log."
				}) : null
			]
		})
	});
}
// src/index.tsx
function SextonVigilPage() {
	const transport = useTransport();
	const api = useMemo(() => createApi(transport), [transport]);
	return /* @__PURE__ */ jsx(VigilPage, { api });
}
export { SextonVigilPage as default };
