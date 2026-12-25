import test from "node:test";
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createWorkflow, transitionWorkflow } from "../src/domain.mjs";
import { createApp } from "../src/server.mjs";

function finishEnrollment(workflow, records = [workflow]) {
  let next = transitionWorkflow(workflow, "submit-enrollment", records);
  next = transitionWorkflow(next, "approve", [next]);
  return next;
}

test("enrollment must be submitted before approval and assessment", () => {
  const workflow = createWorkflow({ id: "w1", learnerId: "l1", courseId: "c1" });
  assert.throws(() => transitionWorkflow(workflow, "approve", [workflow]), /must be submitted/);
  const submitted = transitionWorkflow(workflow, "submit-enrollment", [workflow]);
  const approved = transitionWorkflow(submitted, "approve", [submitted]);
  assert.equal(approved.approval, "approved");
  assert.equal(approved.assessment, "blocked");
  assert.throws(() => transitionWorkflow(approved, "pass-assessment", [approved]), /must be submitted/);
});

test("assessment dependency gate opens only after prerequisite passes", () => {
  const prerequisitePending = createWorkflow({ id: "w1", learnerId: "l1", courseId: "intro" });
  let completePrerequisite = finishEnrollment(prerequisitePending);
  completePrerequisite = transitionWorkflow(completePrerequisite, "open-assessment", [completePrerequisite]);
  completePrerequisite = transitionWorkflow(completePrerequisite, "submit-assessment", [completePrerequisite]);
  completePrerequisite = transitionWorkflow(completePrerequisite, "pass-assessment", [completePrerequisite]);

  const dependent = finishEnrollment(createWorkflow({
    id: "w2", learnerId: "l1", courseId: "advanced", dependencies: ["w1"],
  }));
  assert.throws(() => transitionWorkflow(dependent, "open-assessment", [prerequisitePending, dependent]), /has not passed/);
  const ready = transitionWorkflow(dependent, "open-assessment", [completePrerequisite, dependent]);
  assert.equal(ready.assessment, "ready");
  assert.equal(ready.history.at(-1).action, "open-assessment");
});

test("API rejects missing dependency and records valid state transitions", async (t) => {
  const dataFile = path.join(path.dirname(fileURLToPath(import.meta.url)), `.workflow-${process.pid}-${Date.now()}.json`);
  const server = createApp({ dataFile });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await rm(dataFile, { force: true });
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const create = (body) => fetch(`${baseUrl}/workflows`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal((await create({ id: "bad", learnerId: "l1", courseId: "c1", dependencies: ["missing"] })).status, 400);
  assert.equal((await create({ id: "w1", learnerId: "l1", courseId: "c1" })).status, 201);

  const submitted = await fetch(`${baseUrl}/workflows/w1/transitions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "submit-enrollment" }),
  });
  assert.equal(submitted.status, 200);
  const result = await submitted.json();
  assert.equal(result.enrollment, "submitted");
  assert.equal(result.history.length, 1);
});
