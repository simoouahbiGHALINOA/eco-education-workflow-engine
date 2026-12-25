const MAX_DEPENDENCIES = 100;

function requireText(value, field) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field} is required`);
  return value.trim();
}

export function createWorkflow({ id, learnerId, courseId, dependencies = [] }) {
  if (!Array.isArray(dependencies) || dependencies.length > MAX_DEPENDENCIES) {
    throw new Error(`dependencies must be an array of at most ${MAX_DEPENDENCIES} workflow ids`);
  }
  const cleanDependencies = [...new Set(dependencies.map((id) => requireText(id, "dependency id")))];
  const workflowId = requireText(id, "id");
  if (cleanDependencies.includes(workflowId)) throw new Error("workflow cannot depend on itself");
  return {
    id: workflowId,
    learnerId: requireText(learnerId, "learnerId"),
    courseId: requireText(courseId, "courseId"),
    dependencies: cleanDependencies,
    enrollment: "pending",
    approval: "pending",
    assessment: "blocked",
    history: [],
  };
}

export function transitionWorkflow(workflow, action, workflows) {
  const next = structuredClone(workflow);
  const transitions = {
    "submit-enrollment": () => {
      requireState(next.enrollment === "pending", "enrollment can only be submitted once");
      next.enrollment = "submitted";
    },
    approve: () => {
      requireState(next.enrollment === "submitted", "enrollment must be submitted before approval");
      requireState(next.approval === "pending", "approval is already decided");
      next.approval = "approved";
    },
    reject: () => {
      requireState(next.enrollment === "submitted", "enrollment must be submitted before rejection");
      requireState(next.approval === "pending", "approval is already decided");
      next.approval = "rejected";
    },
    "open-assessment": () => {
      requireState(next.approval === "approved", "approval is required before assessment");
      requireState(next.assessment === "blocked", "assessment is not blocked");
      for (const dependencyId of next.dependencies) {
        const dependency = workflows.find((item) => item.id === dependencyId);
        requireState(Boolean(dependency), `dependency ${dependencyId} does not exist`);
        requireState(dependency.assessment === "passed", `dependency ${dependencyId} has not passed`);
      }
      next.assessment = "ready";
    },
    "submit-assessment": () => {
      requireState(next.assessment === "ready", "assessment must be ready before submission");
      next.assessment = "submitted";
    },
    "pass-assessment": () => {
      requireState(next.assessment === "submitted", "assessment must be submitted before grading");
      next.assessment = "passed";
    },
    "fail-assessment": () => {
      requireState(next.assessment === "submitted", "assessment must be submitted before grading");
      next.assessment = "failed";
    },
  };
  const apply = transitions[action];
  if (!apply) throw new Error(`unsupported action: ${action}`);
  apply();
  next.history.push({ action, state: currentState(next), at: new Date().toISOString() });
  return next;
}

export function currentState(workflow) {
  return {
    enrollment: workflow.enrollment,
    approval: workflow.approval,
    assessment: workflow.assessment,
  };
}

export function assertUniqueId(workflows, workflow) {
  if (workflows.some((item) => item.id === workflow.id)) throw new Error("workflow id already exists");
}

function requireState(condition, message) {
  if (!condition) throw new Error(message);
}
