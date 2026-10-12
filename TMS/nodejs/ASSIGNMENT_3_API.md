# Assignment 3 REST API

Base URL when running locally: `http://localhost:3000`

All three endpoints use a JWT bearer access token. First call `POST /api/login` with the account email and password, then read `accessToken` from the successful response. Send that token in every Assignment 3 API request as `Authorization: Bearer <accessToken>`. Use HTTPS outside local development.

Input values are validated by the backend. Supported user groups are `Admin`, `Project Lead`, `Project Manager`, and `Developer`; supported task states are `open`, `todo`, `doing`, `done`, and `closed`. Invalid types and values return `400`, while invalid permission-group configuration stored in an Application returns `500`.

## CreateTask

`POST /api/CreateTask`

Creates a task in the Open state. Project Lead membership is required.

JSON body:

```json
{
  "applicationAcronym": "TMS",
  "name": "Implement Assignment 3",
  "description": "Create the required REST APIs",
  "planName": "Sprint 1"
}
```

`applicationAcronym` and `name` are mandatory. `description` and `planName` are optional.

JavaScript:

```js
const accessToken = "YOUR_JWT_ACCESS_TOKEN";
const response = await fetch("http://localhost:3000/api/CreateTask", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    applicationAcronym: "TMS",
    name: "Implement Assignment 3",
    description: "Create the required REST APIs",
    planName: "Sprint 1",
  }),
});
console.log(await response.json());
```

curl:

```bash
curl -X POST "http://localhost:3000/api/CreateTask" -H "Authorization: Bearer YOUR_JWT_ACCESS_TOKEN" -H "Content-Type: application/json" -d "{\"applicationAcronym\":\"TMS\",\"name\":\"Implement Assignment 3\",\"description\":\"Create the required REST APIs\",\"planName\":\"Sprint 1\"}"
```

Success (`201`):

```json
{ "task_id": "TMS_12", "task_state": "open", "code": 201 }
```

## GetTaskbyState

`GET /api/GetTaskbyState?state=doing&application=TMS`

Returns tasks in the requested state. `state` is mandatory. `application` is optional. Valid states are `open`, `todo`, `doing`, `done`, and `closed`.

JavaScript:

```js
const accessToken = "YOUR_JWT_ACCESS_TOKEN";
const response = await fetch("http://localhost:3000/api/GetTaskbyState?state=doing&application=TMS", {
  headers: { Authorization: `Bearer ${accessToken}` },
});
console.log(await response.json());
```

curl:

```bash
curl -H "Authorization: Bearer YOUR_JWT_ACCESS_TOKEN" "http://localhost:3000/api/GetTaskbyState?state=doing&application=TMS"
```

Success (`200`):

```json
{
  "tasks": [
    {
      "task_id": "TMS_7",
      "task_name": "Create task board",
      "task_state": "doing",
      "task_owner": "developer1"
    }
  ],
  "count": 1,
  "code": 200
}
```

## PromoteTask2Done

`PATCH /api/PromoteTask2Done`

Moves a task from Doing to Done. The user must belong to the group configured in `App_permit_Doing`. The owner remains unchanged, an audit entry is added, and Project Leads are notified asynchronously.

JSON body:

```json
{
  "task_id": "TMS_7",
  "note": "Implementation complete and ready for review."
}
```

`task_id` is mandatory. `note` is optional.

JavaScript:

```js
const accessToken = "YOUR_JWT_ACCESS_TOKEN";
const response = await fetch("http://localhost:3000/api/PromoteTask2Done", {
  method: "PATCH",
  headers: {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ task_id: "TMS_7", note: "Ready for review." }),
});
console.log(await response.json());
```

curl:

```bash
curl -X PATCH "http://localhost:3000/api/PromoteTask2Done" -H "Authorization: Bearer YOUR_JWT_ACCESS_TOKEN" -H "Content-Type: application/json" -d "{\"task_id\":\"TMS_7\",\"note\":\"Ready for review.\"}"
```

Success (`200`):

```json
{ "task_id": "TMS_7", "task_state": "done", "code": 200 }
```

## Error codes

| Status | Meaning |
| --- | --- |
| 400 | Missing or invalid input |
| 401 | Missing, invalid, expired, or unavailable-account JWT |
| 403 | Authenticated user lacks the required group |
| 404 | Application or task was not found |
| 409 | Duplicate task or invalid/concurrent task state |
| 500 | Unexpected server or database failure |

## Minimum Postman test cases

- CreateTask with valid required fields and with all fields.
- CreateTask with missing fields, an unknown application, an invalid plan, a duplicate name, and a non-Project Lead account.
- GetTaskbyState for every valid state, with and without an application filter.
- GetTaskbyState with a missing or invalid state and with an unauthorized account.
- PromoteTask2Done for a valid Doing task, an unknown task, every non-Doing state, a user outside `App_permit_Doing`, and two concurrent requests for the same task.
- Repeat each endpoint with a missing, malformed, expired, or disabled-account JWT.
