import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Api } from "../api";
import { ApiError } from "../api";
import type { Brief, DemoRound, HistoryRound, StateDoc } from "../types";
import { nightRows, staleNotice } from "../logic/nights";
import { runView } from "../logic/run-state";
import { formatTime } from "../logic/time";
import { PALETTE_CSS } from "../palette";
import { STYLES } from "../styles";
import { BriefSection } from "./brief-section";
import { ChangesSection } from "./changes-section";
import { FoolBox } from "./fool-box";
import { KeepQuiet } from "./keep-quiet";
import { GravesSection } from "./graves-section";
import { Icon } from "./icon";
import { NightLogSection } from "./night-log-section";
import { ReplaysSection } from "./replays-section";
import { OutsideText } from "./outside-text";
import { SettingsSection } from "./settings-section";
import { TargetNames } from "./target-names";

export const REFRESH_MS = 5000;

// The page. Sections in this order: the Brief, what changed overnight, the graves, the night log, the Replays. R10.2.
export function VigilPage({ api, now = () => new Date() }: { readonly api: Api; readonly now?: () => Date }) {
  const [doc, setDoc] = useState<StateDoc | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [runNote, setRunNote] = useState<string | null>(null);
  const [demoRound, setDemoRound] = useState<DemoRound | null>(null);
  const [picked, setPicked] = useState<{ round: HistoryRound; brief: Brief } | null>(null);
  const briefHeading = useRef<HTMLHeadingElement>(null);
  const settingsHeading = useRef<HTMLHeadingElement>(null);
  const waitingFor = useRef<string | null | undefined>(undefined);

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
    void load();
  }, [load]);

  // While a round runs or was asked for, read the state again until the new Brief is there, then move focus to it. R11.5.
  useEffect(() => {
    const waitingOnGateway = typeof doc?.requested === "object" && !!doc.requested.reason;
    if (!doc || doc.demo || waitingOnGateway || (!doc.running && !doc.requested && waitingFor.current === undefined)) return;
    const timer = setTimeout(async () => {
      const next = await load();
      const latest = next?.history?.[0]?.id ?? null;
      if (next && !next.running && !next.requested && waitingFor.current !== undefined && latest !== waitingFor.current) {
        waitingFor.current = undefined;
        setRunNote(null);
        setPicked(null);
        briefHeading.current?.focus();
      }
    }, REFRESH_MS);
    return () => clearTimeout(timer);
  }, [doc, load]);

  const tz = doc?.config.timezone ?? "UTC";
  const history = doc?.history ?? [];
  const nights = useMemo(() => (doc && !doc.demo ? nightRows(history, now(), tz, doc.config.hour) : []), [doc, history, tz, now]);
  const firstNight = !doc?.demo && (history.length <= 1 || doc?.brief?.kind === "first-look");
  const stale = doc && !doc.demo ? staleNotice(history, now()) : null;
  const run = runView({ demo: !!doc?.demo, running: doc?.running, requested: doc?.requested, busy, timeZone: tz });
  const lastFailed = !doc?.demo && doc?.round?.status === "failed";
  const closedNight = !doc?.demo ? history.find((r) => r.closed && r.night === history[0]?.night) ?? null : null;
  const failLine = lastFailed ? [...(doc?.nightlog ?? [])].reverse().find((e) => e.level === "error" && e.roundId === doc?.round?.id)?.text : null;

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

  async function save(update: Parameters<Api["saveConfig"]>[0]) {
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

  const names = new Map((doc?.targets ?? []).map((t) => [t.id, t.kind === "workspace" ? "Workspace" : t.label] as const));
  return (
    <TargetNames.Provider value={names}>
    <div className="sv-root">
      <style>{PALETTE_CSS + STYLES}</style>
      <header className="sv-hero">
        <div className="sv-moon" aria-hidden="true" />
        <div className="sv-hero-row">
          <div>
            <h1 className="sv-title">Sexton Vigil</h1>
            <p className="sv-sub">A night watch over the npm packages your repositories and your agents run.</p>
          </div>
          <div className="sv-run">
            <button type="button" className="sv-btn sv-btn-primary" disabled={run.disabled || !doc || !!doc.configProblem} onClick={pressRun}>
              <Icon name={run.disabled ? "Clock" : "Play"} />
              {run.label}
            </button>
            <span className="sv-run-status" role="status">
              {runNote ?? run.status ?? ""}
            </span>
          </div>
        </div>
      </header>

      {problem ? (
        <div className="sv-banner sv-banner-error" role="alert">
          <p>{problem}</p>
          <button type="button" className="sv-btn sv-btn-small" onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : null}

      {doc?.demo ? (
        <div className="sv-banner sv-banner-demo">
          <p>
            <strong>Demo data.</strong> Everything below is seeded. Nothing here is live, and nothing leaves this machine.
          </p>
          <button type="button" className="sv-btn sv-btn-small" onClick={focusSettings}>
            Go to the settings to leave Demo mode
          </button>
        </div>
      ) : null}

      {doc?.configProblem ? (
        <div className="sv-banner sv-banner-error" role="alert">
          <p>The settings could not be read: {doc.configProblem.join(" ")}</p>
          <button type="button" className="sv-btn sv-btn-small" onClick={focusSettings}>
            Go to the settings and save them again
          </button>
        </div>
      ) : null}

      {stale ? (
        <div className="sv-banner sv-banner-warn" role="status">
          <p>{stale}</p>
          <button type="button" className="sv-btn sv-btn-small" onClick={pressRun} disabled={run.disabled}>
            {run.label}
          </button>
        </div>
      ) : null}

      {lastFailed ? (
        <div className="sv-banner sv-banner-error" role="alert">
          <p>
            <strong>The last round failed.</strong> {failLine ?? "The night log has the reason."} Check the Sexton command in the settings, then run the rounds again.
          </p>
          <button type="button" className="sv-btn sv-btn-small" onClick={pressRun} disabled={run.disabled}>
            {run.label}
          </button>
        </div>
      ) : null}

      {closedNight ? (
        <div className="sv-banner sv-banner-warn" role="status">
          <p>
            <strong>Night {closedNight.night} could not be read.</strong> It was tried {closedNight.attempt ?? 3} times on different hours. {closedNight.unreadable?.length ? (
              <>
                <OutsideText value={closedNight.unreadable.join(", ")} max={500} /> could not be read.
              </>
            ) : (
              ""
            )} No more tries are made tonight, and the next night starts fresh. You can still run the rounds now.
          </p>
          <button type="button" className="sv-btn sv-btn-small" onClick={pressRun} disabled={run.disabled}>
            {run.label}
          </button>
        </div>
      ) : null}

      {doc && !doc.demo && doc.next && !doc.history?.length ? (
        <div className="sv-banner sv-banner-warn">
          <p>{doc.next}</p>
          <button type="button" className="sv-btn sv-btn-small" onClick={doc.next.startsWith("Run") ? pressRun : focusSettings}>
            {doc.next.startsWith("Run") ? run.label : "Go to the settings"}
          </button>
        </div>
      ) : null}

      {doc?.judging && !doc.demo ? (
        <div className="sv-banner sv-banner-warn" role="status">
          <p>
            The Judge is reading the changes of round {doc.judging.roundId}, woken {formatTime(doc.judging.wokenAt, tz)}. The Brief below is from the round before. The changes and the graves are from round {doc.judging.roundId}.
          </p>
        </div>
      ) : null}

      {demoRound ? (
        <section className="sv-section" aria-labelledby="sv-demo-round">
          <div className="sv-section-head">
            <h2 className="sv-h2" id="sv-demo-round">
              A seeded round
            </h2>
            <span className="sv-demo-tag">Demo data</span>
          </div>
          <ol>
            {demoRound.steps.map((s, i) => (
              <li key={i}>
                <time>{s.at} UTC</time> {s.text}
              </li>
            ))}
          </ol>
          <button type="button" className="sv-btn sv-btn-small" onClick={() => setDemoRound(null)}>
            Close the seeded round
          </button>
        </section>
      ) : null}

      {doc ? (
        <>
          <BriefSection
            ref={briefHeading}
            brief={shownBrief}
            demo={doc.demo}
            timeZone={tz}
            nights={nights}
            shownRound={picked?.round.id ?? shownBrief?.roundId ?? null}
            onPickRound={async (round) => {
              if (round.id === doc.brief?.roundId) {
                setPicked(null);
                return;
              }
              try {
                const res = await api.roundBrief(round.id);
                setPicked({ round, brief: res.brief });
              } catch {
                setPicked(null);
              }
            }}
            emptyAction={doc.demo ? null : { label: run.label, onPress: pressRun }}
          />
          {doc.brief ? <FoolBox api={api} /> : null}
          <ChangesSection doc={doc.changes ?? { changes: [] }} targets={doc.targets ?? []} demo={doc.demo} firstNight={firstNight} olderShown={!!picked} timeZone={tz} />
          <KeepQuiet api={api} doc={doc} timeZone={tz} onChanged={load} />
          <GravesSection targets={doc.targets ?? []} changes={doc.changes?.changes ?? []} demo={doc.demo} timeZone={tz} olderShown={!!picked} />
          <NightLogSection entries={doc.nightlog ?? []} nights={nights} demo={doc.demo} timeZone={tz} />
          <ReplaysSection replays={doc.replays ?? []} api={api} />
          <SettingsSection ref={settingsHeading} config={doc.config} onSave={save} />
        </>
      ) : !problem ? (
        <p className="sv-note" role="status">
          Reading the night log.
        </p>
      ) : null}
    </div>
    </TargetNames.Provider>
  );
}
