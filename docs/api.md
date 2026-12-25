# Education workflow API

A dependency-free state machine for education enrollment, approval, and assessment. Explicit transitions prevent out-of-order decisions; a course assessment can open only after approval and all referenced prerequisite workflows have passed.

## Run locally

Requires Node.js 20 or newer.

```sh
npm ci
npm run check
npm run lint
npm test
npm run build
npm start
```

The JSON API listens on `http://127.0.0.1:4173`. Set `PORT` to change the port and `ECO_DATA_DIR` to select the local state directory.

## Endpoints

- `GET /health` — service status.
- `GET /workflows` — list enrollment workflows.
- `POST /workflows` — create a workflow with `id`, `learnerId`, `courseId`, and optional existing workflow IDs in `dependencies`.
- `POST /workflows/{id}/transitions` — transition using one of `submit-enrollment`, `approve`, `reject`, `open-assessment`, `submit-assessment`, `pass-assessment`, or `fail-assessment`.

Example:

```sh
curl -X POST http://127.0.0.1:4173/workflows \
  -H 'content-type: application/json' \
  -d '{"id":"learner-7-bio","learnerId":"learner-7","courseId":"biology-101"}'
curl -X POST http://127.0.0.1:4173/workflows/learner-7-bio/transitions \
  -H 'content-type: application/json' \
  -d '{"action":"submit-enrollment"}'
```

## State and boundaries

Approval requires enrollment submission. Assessment requires approval, and every declared prerequisite workflow must have passed before assessment can open. State and timestamped history are atomically persisted as JSON.

See the [architecture guide](architecture.md) for the transition graph and dependency gate. This is a single-process starter, not a production queue or student information system; identity, concurrent distributed writes, and external LMS integrations are out of scope.
