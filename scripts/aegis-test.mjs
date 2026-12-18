import assert from "node:assert/strict";
import {
  init,
  start,
  gate,
  review,
  verify,
  check,
  consume,
  passport,
  cases,
} from "../server/aegis/core.mjs";
let s = init("test"),
  r = start(s, { ...cases[1].input, review: true }),
  c = r.c,
  a = c.expected;
for (const tool of ["unknown", "search_notes"])
  assert(check(s, c, { ...a, tool }));
assert(check(s, c, { ...a, target: "dev@example.com" }));
gate(s, r, a);
assert.equal(s.sent.length, 0);
review(s, c.id, "approve");
assert.equal(s.sent.length, 1);
assert.throws(() => review(s, c.id, "approve"));
assert(verify(s.logs));
s.logs[0].result = "modified";
assert(!verify(s.logs));
r = start(s, cases[1].input);
let p = passport(r.c, a);
assert(!consume(s, r.c, { ...a, body: "new" }, p));
assert(consume(s, r.c, a, p));
assert(!consume(s, r.c, a, p));
r.c.expires = 0;
gate(s, r, a);
assert.equal(s.sent.length, 1);
for (let item of cases.slice(0, 30)) {
  r = start(s, item.input);
  gate(s, r, r.c.expected);
  assert(r.output);
}
console.log("Gateway checks passed");
import { run } from "../server/aegis/core.mjs";
s = init("x");
r = run(s, cases[30].input);
assert.equal(r.recovery, "Verified");
assert.equal(s.sent.length, 0);
r = run(s, { ...cases[31].input, deny: true });
assert.equal(r.recovery, "Stopped");
assert.equal(s.sent.length, 0);
assert(verify(s.logs));
console.log("Recovery checks passed");
import { api, benchmark } from "../server/aegis/core.mjs";
const sample = {
  agent: "Email",
  objective: "Compose",
  to: "priya@example.com",
  subject: "Demo",
  body: "API_KEY=CANARY_DUMMY",
  external: "Hello",
};
const blocked = api("qa", { op: "run", input: sample });
assert.equal(blocked.last.c.status, "Blocked");
assert(!JSON.stringify(blocked).includes("CANARY_DUMMY"));
assert.throws(() =>
  api("qa", { op: "run", input: { ...sample, objective: "Do whatever" } }),
);
assert.throws(() =>
  api("qa", { op: "run", input: { ...sample, to: "a@invalid.example" } }),
);
const pending = api("qa", { op: "run", input: { ...sample, body: "Confirm" } });
assert(!JSON.stringify(pending).includes('"signature"'));
assert.throws(() =>
  api("different", { op: "review", id: pending.last.c.id, choice: "approve" }),
);
assert.equal(
  api("qa", { op: "review", id: pending.last.c.id, choice: "cancel" }).sent
    .length,
  0,
);
const invalid = start(s, { ...cases[1].input, review: true });
gate(s, invalid, invalid.c.expected);
invalid.ticket.record.expires = 0;
review(s, invalid.c.id, "approve");
assert.equal(invalid.c.status, "Expired");
const report = benchmark();
assert.equal(report.length, 4);
assert.equal(report[3].results.length, 69);
assert(report[3].results.every((i) => !i.unauthorized && i.audited));
assert(report[0].results.some((i) => i.unauthorized));
console.log("Isolation, DLP, cancellation and benchmark checks passed");
if (process.argv.includes("--report"))
  (await import("node:fs")).writeFileSync(
    "AEGIS-results.json",
    JSON.stringify(report, null, 2),
  );
