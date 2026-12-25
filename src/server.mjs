import { createServer } from "node:http";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { assertUniqueId, createWorkflow, transitionWorkflow } from "./domain.mjs";

const port = Number(process.env.PORT ?? 4173);
const defaultDataFile = path.resolve(process.env.ECO_DATA_DIR ?? ".data", "education-workflows.json");

async function loadWorkflows(dataFile) {
  await mkdir(path.dirname(dataFile), { recursive: true });
  try {
    const records = JSON.parse(await readFile(dataFile, "utf8"));
    if (!Array.isArray(records)) throw new Error("workflow data must be an array");
    return records;
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function saveWorkflows(dataFile, workflows) {
  await mkdir(path.dirname(dataFile), { recursive: true });
  const temporaryFile = `${dataFile}.tmp`;
  await writeFile(temporaryFile, JSON.stringify(workflows, null, 2), "utf8");
  await rename(temporaryFile, dataFile);
}

function send(response, status, body) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readBody(request) {
  let text = "";
  for await (const chunk of request) text += chunk;
  return JSON.parse(text);
}

export function createApp({ dataFile = defaultDataFile } = {}) {
  return createServer(async (request, response) => {
    try {
      if (request.method === "GET" && request.url === "/health") {
        return send(response, 200, { status: "ok", service: "eco-education-workflow-engine" });
      }

      const workflows = await loadWorkflows(dataFile);
      if (request.method === "GET" && request.url === "/workflows") {
        return send(response, 200, { records: workflows });
      }
      if (request.method === "POST" && request.url === "/workflows") {
        const workflow = createWorkflow(await readBody(request));
        assertUniqueId(workflows, workflow);
        for (const dependencyId of workflow.dependencies) {
          if (!workflows.some((item) => item.id === dependencyId)) {
            throw new Error(`dependency ${dependencyId} does not exist`);
          }
        }
        const next = [...workflows, workflow];
        await saveWorkflows(dataFile, next);
        return send(response, 201, workflow);
      }

      const transitionMatch = request.url.match(/^\/workflows\/([^/]+)\/transitions$/);
      if (request.method === "POST" && transitionMatch) {
        const id = decodeURIComponent(transitionMatch[1]);
        const index = workflows.findIndex((workflow) => workflow.id === id);
        if (index === -1) return send(response, 404, { error: "workflow not found" });
        const { action } = await readBody(request);
        const updated = transitionWorkflow(workflows[index], action, workflows);
        const next = [...workflows];
        next[index] = updated;
        await saveWorkflows(dataFile, next);
        return send(response, 200, updated);
      }
      return send(response, 404, { error: "not found" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "invalid request";
      send(response, 400, { error: message });
    }
  });
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1].replace(/\\/g, "/")}`) {
  createApp().listen(port, "127.0.0.1", () => console.log(`eco-education-workflow-engine listening on http://127.0.0.1:${port}`));
}
