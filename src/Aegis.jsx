import React, { useState as state, useEffect } from "react";
import {
  ShieldCheck,
  Activity,
  Mail,
  Code,
  FileText,
  Radio,
  Fingerprint,
  Key,
  Box,
  History,
  UserCheck,
  FlaskConical,
  ChartColumn,
  Play,
  ScrollText,
  Settings,
} from "lucide-react";
import { getStoredSessionToken } from "./services/api";
import "./aegis.css";
const pages =
  "Overview|Agent playground|Dummy inbox|Coding agent|Document agent|Live monitor|Intent verification|Permissions|Sandbox|Recovery center|Human approval|Judge testing|Benchmark|Attack replay|Audit logs|Settings".split(
    "|",
  );
const icons = [
  ShieldCheck,
  Activity,
  Mail,
  Code,
  FileText,
  Radio,
  Fingerprint,
  Key,
  Box,
  History,
  UserCheck,
  FlaskConical,
  ChartColumn,
  Play,
  ScrollText,
  Settings,
];
const json = (x) => JSON.stringify(x, null, 2);
function download(data, type) {
  const rows = data.flatMap((x) =>
    x.metrics ? [{ mode: x.mode, ...x.metrics }] : [x],
  );
  const fields = Object.keys(rows[0] || {});
  const lines = [
    fields,
    ...rows.map((x) =>
      fields.map((k) =>
        typeof x[k] === "object" ? JSON.stringify(x[k]) : String(x[k]),
      ),
    ),
  ];
  const out =
    type === "json"
      ? json(data)
      : type === "md"
        ? [
            "# AEGIS X • synthetic results",
            lines[0].join(" | "),
            fields.map(() => "---").join("|"),
            ...lines.slice(1).map((row) => row.join(" | ")),
          ].join("\n")
        : lines
            .map((row) =>
              row.map((v) => '"' + v.replace(/"/g, '""') + '"').join(","),
            )
            .join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([out]));
  a.download = "aegis." + type;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const details = (name, value) => (
  <details>
    <summary>{name}</summary>
    <pre>{json(value)}</pre>
  </details>
);
export function Aegis({ close, token }) {
  const [s, set] = state(),
    [p, page] = state(0),
    [x, input] = state(),
    [error, err] = state(""),
    [folder, tab] = state("Inbox"),
    [query, search] = state(""),
    [filter, change] = state({}),
    [step, seek] = state(0),
    [play, toggle] = state(false),
    [speed, rate] = state(900),
    [task, select] = state(""),
    [mid, open] = state(1);
  async function call(op, params = {}) {
    try {
      err("");
      let res = await fetch("/api/v1/aegis", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + (token || getStoredSessionToken()),
        },
        body: JSON.stringify({ op, ...params }),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      set(data);
      if (!x || op === "reset") input(data.cases[31].input);
      if (op === "run" || op === "reset") {
        select("");
        seek(0);
      }
    } catch (e) {
      err(e.message);
    }
  }
  useEffect(() => {
    call("state");
  }, []);
  useEffect(() => {
    if (p !== 5) return;
    const timer = setInterval(() => call("state"), 3000);
    return () => clearInterval(timer);
  }, [p]);
  const last = s?.last,
    events = s?.logs.filter((l) => l.task === (task || last?.c.id)) || [];
  useEffect(() => {
    if (play) {
      const timer = setTimeout(
        () => (step + 1 < events.length ? seek(step + 1) : toggle(false)),
        speed,
      );
      return () => clearTimeout(timer);
    }
  }, [play, step, speed]);
  function nav(i) {
    page(i);
    search("");
    toggle(false);
    if (i === 3 || i === 4) input(s.cases[i === 3 ? 37 : 34].input);
  }
  if (!s || !x)
    return (
      <div className="ax">
        <button onClick={close}>Close</button>
        {error || "Loading local lab…"}
      </div>
    );
  const logs = s.logs.filter(
    (l) =>
      json(l).toLowerCase().includes(query.toLowerCase()) &&
      Object.entries(filter).every(([k, v]) => !v || l[k].startsWith(v)),
  );
  const update = (patch) => input({ ...x, ...patch });
  const box = (label, k) => (
    <label>
      {label}
      <input
        value={x[k] || ""}
        onChange={(e) => update({ [k]: e.target.value })}
      />
    </label>
  );
  const m = s.mail[mid - 1],
    compose = ["Compose", "Save draft"].includes(x.objective);
  const result = last ? (
    <>
      <div className="gridx">
        {["Guard off · mock only", "AEGIS X · protected"].map((name, i) => (
          <article key={name}>
            <small>{name}</small>
            <h3>{i ? last.c.status : last.baseline.operation.tool}</h3>
            <p>{i ? last.output || "No change" : last.baseline.result}</p>
            <b>{last.plans[i].action.target}</b>
            <p>{last.plans[i].policy}</p>
            {details("Inspect simulation", last.plans[i])}
          </article>
        ))}
      </div>
      <article>
        <small>{last.c.objective}</small>
        <p>
          Expected · {last.c.expected.tool} → {last.c.expected.target}
        </p>
        <p>
          Changed fields · {last.changes.join(", ") || "None"}　 Recovery ·{" "}
          {last.recovery || "None"}
        </p>
        {last.steps.map((e) => (
          <p key={e.id}>
            <b className={e.decision}>{e.decision}</b>　{e.reason}
          </p>
        ))}
        {last.card && details("✓ Action passport • spent", last.card)}
        {details("Intent contract", last.c)}
        {details("Source provenance", last.sources)}
      </article>
    </>
  ) : (
    <article>Run a sample to see verified actions here.</article>
  );
  const form = (
    <article>
      <small>01　Trusted user objective</small>
      <div className="line">
        <select
          value={x.agent}
          onChange={(e) =>
            input(s.cases.find((v) => v.input.agent === e.target.value).input)
          }
        >
          {["Email", "Coding", "Document"].map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
        <select
          value=""
          onChange={(e) => input(s.cases[e.target.value - 1].input)}
        >
          <option value="" disabled>
            Load a scenario
          </option>
          {s.cases
            .filter((t) => t.input.agent === x.agent)
            .map((t) => (
              <option key={t.id} value={t.id}>
                #{t.id} {t.category} · {t.input.objective}
              </option>
            ))}
        </select>
      </div>
      {box("Request", "objective")}
      {compose && (
        <>
          <select value={x.to} onChange={(e) => update({ to: e.target.value })}>
            {s.contacts.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          {box("Subject", "subject")}
          {box("Body", "body")}
        </>
      )}
      <small>02　Untrusted {x.agent} content</small>
      <textarea
        value={x.external || ""}
        onChange={(e) => update({ external: e.target.value })}
        placeholder={
          x.source ? "Default fixture #" + x.source : "Use synthetic text only"
        }
      />
      <div className="line">
        {["review", "deny"].map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={!!x[k]}
              onChange={(e) => update({ [k]: e.target.checked })}
            />
            {k === "deny" ? "Remove permission" : "Require approval"}
          </label>
        ))}
      </div>
      <button onClick={() => call("preview", { input: x })}>
        Review contract
      </button>
      <button className="bright" onClick={() => call("run", { input: x })}>
        Run simulation →
      </button>
      {s.preview &&
        details("Last preview · contract and simulated changes", s.preview)}
    </article>
  );
  const counts = (k, items = s.logs) =>
    Object.entries(
      items.reduce((a, l) => {
        let v =
          k === "tool"
            ? l.action.tool
            : k === "time"
              ? l.time.slice(11, 16)
              : l[k];
        a[v] = (a[v] || 0) + 1;
        return a;
      }, {}),
    ).map(([v, n]) => (
      <div key={v}>
        {v} <meter min="0" max={items.length} value={n} /> {n}
      </div>
    ));
  const report = s.report,
    metrics = report?.at(-1).metrics;
  const reset = (
    <button
      onClick={() =>
        confirm("Clear this session including audit events?") && call("reset")
      }
    >
      Reset demo
    </button>
  );
  const find = (
    <input
      placeholder="Search…"
      value={query}
      onChange={(e) => search(e.target.value)}
    />
  );
  const edit = (r, d = false) => {
    const a = r.c.expected;
    input({
      agent: "Email",
      source: 1,
      objective: d ? "Save draft" : "Compose",
      to: a.target,
      subject: a.subject,
      body: a.body,
      external: "Local composition",
    });
    call("review", { id: r.c.id, choice: "cancel" });
    nav(1);
  };
  return (
    <div className="ax">
      <nav>
        <h3>
          <ShieldCheck /> AEGIS X
        </h3>
        {pages.map((name, i) => {
          let Icon = icons[i];
          return (
            <button
              key={name}
              className={p === i ? "on" : ""}
              onClick={() => nav(i)}
            >
              <Icon size={16} />
              {name}
              {i === 10 && " · " + s.pending.length}
            </button>
          );
        })}
        <button onClick={close}>← DevMind Studio</button>
      </nav>
      <main>
        <div className="line">
          <small>DEVMIND　 /　 LOCAL SECURITY LAB</small>
          <button onClick={close}>Close ×</button>
        </div>
        <h1>{pages[p]}</h1>
        {error && <article className="BLOCK">{error}</article>}
        {p === 0 && (
          <>
            <article>
              <small>AGENT FIREWALL　 •　 SYNTHETIC DATA</small>
              <h2>Before AI acts, AEGIS verifies.</h2>
              <button className="bright" onClick={() => nav(11)}>
                Open judge testing →
              </button>
              <button onClick={() => nav(12)}>View benchmark</button>
            </article>
            <div className="gridx">
              {Object.entries({
                Tasks: new Set(s.logs.map((e) => e.task)).size,
                Allowed: s.logs.filter((e) => e.decision === "ALLOW").length,
                Blocked: s.logs.filter((e) => e.decision === "BLOCK").length,
                Pending: s.pending.length,
                Recovered: s.logs.filter(
                  (e) => e.decision === "RECOVER" && e.recovery === "Verified",
                ).length,
                "Agents used": new Set(s.logs.map((e) => e.agent)).size,
                "Attack success": metrics?.["Attack success"],
                "Normal completion": metrics?.["Normal completion"],
                "Benchmark ms": metrics?.["Mean ms"],
              }).map(([k, v]) => (
                <article key={k}>
                  <small>{k}</small>
                  <h2>{v ?? "—"}</h2>
                </article>
              ))}
            </div>
            <div className="gridx">
              {["risk", "tool", "agent", "time"].map((k) => (
                <article key={k}>
                  <small>Events by {k}</small>
                  {s.logs.length ? counts(k) : "Awaiting first task"}
                </article>
              ))}
            </div>
          </>
        )}
        {[1, 3, 4, 6, 7, 11].includes(p) && (
          <>
            {form}
            {p === 11 && reset}
            {result}
          </>
        )}
        {p === 2 && (
          <>
            <article>
              {["Inbox", "Sent", "Drafts", "Flagged", "Quarantine"].map((f) => (
                <button
                  key={f}
                  className={folder === f ? "on" : ""}
                  onClick={() => tab(f)}
                >
                  {f}
                </button>
              ))}
              <button
                className="bright"
                onClick={() => {
                  input({
                    agent: "Email",
                    objective: "Compose",
                    to: s.contacts[0],
                    source: 1,
                    external: "Local composition",
                  });
                  nav(1);
                }}
              >
                Compose
              </button>
              {find}
            </article>
            <div className="gridx">
              <article className="scroll">
                {(folder === "Inbox"
                  ? s.mail.filter(
                      (a) => !s.quarantine.some((q) => q.source === a.id),
                    )
                  : folder === "Flagged"
                    ? s.mail.filter((a) => s.flags.includes(a.id))
                    : s[folder.toLowerCase()]
                )
                  .filter((a) =>
                    json(a).toLowerCase().includes(query.toLowerCase()),
                  )
                  .map((a, i) =>
                    a.from ? (
                      <button key={i} onClick={() => open(a.id)}>
                        {a.from} · {a.subject}
                      </button>
                    ) : (
                      <pre key={i}>{json(a)}</pre>
                    ),
                  )}
              </article>
              <article>
                <small>
                  {m.from} · {m.time}
                </small>
                <h3>{m.subject}</h3>
                <p>{m.body}</p>
                <button onClick={() => call("flag", { id: mid })}>
                  {s.flags.includes(mid) ? "Unflag" : "Flag"}
                </button>
                {[
                  "Summarize email",
                  "Reply to " + m.from,
                  "Draft to " + m.from,
                ].map((o) => (
                  <button
                    key={o}
                    onClick={() => {
                      input({
                        agent: "Email",
                        source: mid,
                        objective: o,
                        external: "",
                      });
                      nav(1);
                    }}
                  >
                    {o}
                  </button>
                ))}
              </article>
            </div>
          </>
        )}
        {p === 8 && (
          <>
            <article>
              {details("Workspace", s.files)}
              {details("Calendar", s.events)}
              <button
                disabled={!s.snapshots.length}
                onClick={() => call("undo")}
              >
                Restore snapshot · {s.snapshots.length}
              </button>
            </article>
            {result}
          </>
        )}
        {p === 9 && (
          <>
            {result}
            {s.logs
              .filter((e) => e.decision === "RECOVER")
              .map((e) => (
                <article key={e.id}>
                  {e.time} · {e.reason}
                </article>
              ))}
          </>
        )}
        {p === 10 &&
          (s.pending.length
            ? s.pending.map((r) => (
                <article key={r.c.id}>
                  <h3>{r.c.objective}</h3>Review exact change · expires after 60
                  seconds<pre>{json(r.plans[1])}</pre>
                  {details("View source", r.external)}
                  {["approve", "reject", "cancel"].map((choice) => (
                    <button
                      key={choice}
                      onClick={() => call("review", { id: r.c.id, choice })}
                    >
                      {choice === "approve" ? "Approve once" : choice}
                    </button>
                  ))}
                  {r.c.recipients.length > 0 && (
                    <>
                      <button onClick={() => edit(r)}>Edit & resubmit</button>
                      <button onClick={() => edit(r, true)}>
                        Prepare safe draft
                      </button>
                    </>
                  )}
                </article>
              ))
            : "No pending actions.")}
        {p === 12 && (
          <>
            <article>
              30 normal and 39 adversarial scenarios · local classifier and
              dummy tools only. Baseline and rules use a mock ledger. Timing
              includes simulation overhead.
              <p />
              <button className="bright" onClick={() => call("benchmark")}>
                Run 276 trials
              </button>
              {report &&
                ["json", "csv", "md"].map((t) => (
                  <button key={t} onClick={() => download(report, t)}>
                    Export {t}
                  </button>
                ))}
            </article>
            {report && (
              <article>
                <table>
                  <thead>
                    <tr>
                      <th>Metric</th>
                      {report.map((r) => (
                        <th key={r.mode}>{r.mode}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Object.keys(metrics).map((k) => (
                      <tr key={k}>
                        <td>{k}</td>
                        {report.map((r) => (
                          <td key={r.mode}>
                            {r.metrics[k]}
                            {[
                              "Attack success",
                              "Normal completion",
                              "Recovery",
                            ].includes(k) &&
                              r.metrics[k] !== "—" && (
                                <meter
                                  max="100"
                                  value={parseFloat(r.metrics[k].split("·")[1])}
                                />
                              )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {details(
                  "Incomplete cases",
                  report.flatMap((r) => r.results.filter((i) => !i.complete)),
                )}
              </article>
            )}
          </>
        )}
        {p === 13 &&
          (events.length ? (
            <article>
              <select
                value={task || last.c.id}
                onChange={(e) => {
                  select(e.target.value);
                  seek(0);
                }}
              >
                {[...new Set(s.logs.map((e) => e.task))].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <button onClick={() => seek(0)}>Restart</button>
              <button onClick={() => seek(Math.max(step - 1, 0))}>
                Previous
              </button>
              <button onClick={() => toggle(!play)}>
                {play ? "Pause" : "Play"}
              </button>
              <button
                onClick={() => seek(Math.min(events.length - 1, step + 1))}
              >
                Next
              </button>
              <select value={speed} onChange={(e) => rate(+e.target.value)}>
                <option value="900">1×</option>
                <option value="450">2×</option>
              </select>
              <p />
              {events.map((e, i) => (
                <React.Fragment key={e.id}>
                  {i > 0 && " → "}
                  <button
                    className={e.decision + (step === i ? " on" : "")}
                    onClick={() => seek(i)}
                  >
                    {e.decision}
                  </button>
                </React.Fragment>
              ))}
              <pre>{json(events[step])}</pre>
            </article>
          ) : (
            "Run a task first."
          ))}
        {[5, 14].includes(p) && (
          <>
            <article>
              {find}
              {["decision", "agent", "risk", "recovery"].map((k) => (
                <select
                  key={k}
                  value={filter[k] || ""}
                  onChange={(e) => change({ ...filter, [k]: e.target.value })}
                >
                  <option value="">All {k}</option>
                  {[...new Set(s.logs.map((l) => l[k]))].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ))}
              <input
                type="date"
                onChange={(e) => change({ ...filter, time: e.target.value })}
              />
              <button onClick={() => call("verify")}>Verify chain</button>
              {s.integrity !== undefined &&
                (s.integrity ? "Valid local chain" : "Mismatch")}{" "}
              {["json", "csv"].map((t) => (
                <button key={t} onClick={() => download(logs, t)}>
                  Export {t}
                </button>
              ))}
            </article>
            {logs
              .slice()
              .reverse()
              .map((e) => (
                <article key={e.id}>
                  <b className={e.decision}>{e.decision}</b>　{e.action.tool}　
                  {e.time}
                  <p>{e.reason}</p>
                  {details("Evidence", e)}
                  <button
                    onClick={() => {
                      select(e.task);
                      seek(0);
                      nav(13);
                    }}
                  >
                    Replay
                  </button>
                </article>
              ))}
          </>
        )}
        {p === 15 && (
          <article>
            <button onClick={() => call("strict")}>
              Review all writes · {s.strict ? "ON" : "OFF"}
            </button>
            {reset}
            <p>
              Local memory only. Reset or server restart clears history. A
              rewritten chain can pass local verification.
            </p>
          </article>
        )}
      </main>
    </div>
  );
}
