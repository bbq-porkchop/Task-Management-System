const db = require("./database");
const { requireBearerAuth } = require("./auth");
const { allowedRoles, checkGroup } = require("./permissions");
const { sendTaskReadyForApproval } = require("./mailer");
const { notifyTaskChanged } = require("./tms");

const TASK_STATES = ["open", "todo", "doing", "done", "closed"];

function parseTaskHistory(notes) {
  if (!notes) return [];
  try {
    const history = typeof notes === "string" ? JSON.parse(notes) : notes;
    return Array.isArray(history) ? history : [];
  } catch {
    return [];
  }
}

function addTransition(notes, previousState, state, user, note = "") {
  const history = parseTaskHistory(notes);
  const entry = {
    type: "transition",
    previousState,
    state,
    transitionedBy: user.username,
    transitionedById: user.id,
    transitionedAt: new Date().toISOString(),
  };
  if (note) entry.note = note;
  history.push(entry);
  return JSON.stringify(history);
}

function registerApiRoutes(app) {
  /** CreateTask: create an Open task with an application-scoped generated ID. */
  app.post("/api/CreateTask", requireBearerAuth, async (req, res) => {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ code: 400, message: "A JSON object request body is required" });
    }
    if (typeof (req.body.applicationAcronym ?? req.body.application) !== "string"
        || typeof req.body.name !== "string"
        || (req.body.description != null && typeof req.body.description !== "string")
        || (req.body.planName != null && typeof req.body.planName !== "string")) {
      return res.status(400).json({ code: 400, message: "Application acronym, task name, description, and plan name must be strings" });
    }
    const applicationAcronym = String(req.body.applicationAcronym || req.body.application || "").trim().toUpperCase();
    const name = String(req.body.name || "").trim();
    const description = String(req.body.description || "").trim();
    const planName = req.body.planName == null || req.body.planName === "" ? null : String(req.body.planName).trim();

    if (!applicationAcronym || applicationAcronym.length > 50) return res.status(400).json({ code: 400, message: "A valid application acronym is required" });
    if (!/^[A-Z0-9_-]+$/.test(applicationAcronym)) return res.status(400).json({ code: 400, message: "Application acronym may contain only letters, numbers, hyphens, and underscores" });
    if (!name || name.length > 100) return res.status(400).json({ code: 400, message: "Task name is required and must be 100 characters or fewer" });
    if (description.length > 65535) return res.status(400).json({ code: 400, message: "Task description is too long" });
    if (planName && planName.length > 100) return res.status(400).json({ code: 400, message: "Plan name must be 100 characters or fewer" });
    let connection;
    try {
      if (!(await checkGroup(req.user.id, "Project Lead"))) {
        return res.status(403).json({ code: 403, message: "Project Lead access required" });
      }
      connection = await db.getConnection();
      await connection.beginTransaction();

      const [projectLeads] = await connection.execute(
        `SELECT id FROM Users
         WHERE id = ? AND is_active = TRUE
           AND JSON_CONTAINS(role, JSON_QUOTE('Project Lead'))
         LIMIT 1 FOR UPDATE`,
        [req.user.id],
      );
      if (!projectLeads.length) {
        await connection.rollback();
        return res.status(403).json({ code: 403, message: "Project Lead access required" });
      }

      const [applications] = await connection.execute(
        `SELECT App_ID AS id, App_Acronym AS acronym, App_Rnumber AS runningNumber
         FROM Application WHERE App_Acronym = ? LIMIT 1 FOR UPDATE`,
        [applicationAcronym],
      );
      if (!applications.length) {
        await connection.rollback();
        return res.status(404).json({ code: 404, message: "Application not found" });
      }

      if (planName) {
        const [plans] = await connection.execute(
          `SELECT Plan_ID FROM Plan
           WHERE Plan_MVP_name = ? AND Plan_app_Acronym = ?
           LIMIT 1 FOR UPDATE`,
          [planName, applicationAcronym],
        );
        if (!plans.length) {
          await connection.rollback();
          return res.status(400).json({ code: 400, message: "The selected plan does not belong to this application" });
        }
      }

      const [duplicates] = await connection.execute("SELECT Task_id FROM Task WHERE Task_name = ? LIMIT 1 FOR UPDATE", [name]);
      if (duplicates.length) {
        await connection.rollback();
        return res.status(409).json({ code: 409, message: "Task name is already in use" });
      }

      const nextRunningNumber = Number(applications[0].runningNumber) + 1;
      const taskId = `${applications[0].acronym}_${nextRunningNumber}`;
      const initialNotes = addTransition(null, null, "open", req.user);
      await connection.execute(
        `INSERT INTO Task
           (Task_id, Task_name, Task_description, Task_notes, Task_plan,
            Task_app_Acronym, Task_state, Task_creator, Task_owner, Task_createDate)
         VALUES (?, ?, ?, ?, ?, ?, 'open', ?, NULL, CURRENT_TIMESTAMP)`,
        [taskId, name, description, initialNotes, planName, applicationAcronym, req.user.id],
      );
      await connection.execute("UPDATE Application SET App_Rnumber = ? WHERE App_ID = ?", [nextRunningNumber, applications[0].id]);
      await connection.commit();
      notifyTaskChanged(applicationAcronym, {
        id: taskId,
        name,
        description,
        planName,
        state: "open",
        ownerName: null,
        createDate: new Date().toISOString().slice(0, 10),
      });
      return res.status(201).json({ task_id: taskId, task_state: "open", code: 201 });
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {});
      if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ code: 409, message: "Task name or generated task ID is already in use" });
      console.error("CreateTask API error:", error);
      return res.status(500).json({ code: 500, message: "Unable to create the task" });
    } finally {
      if (connection) connection.release();
    }
  });

  /** GetTaskbyState: retrieve tasks in one validated state, optionally scoped to an application. */
  app.get("/api/GetTaskbyState", requireBearerAuth, async (req, res) => {
    if (Array.isArray(req.query.state) || Array.isArray(req.query.application) || Array.isArray(req.query.applicationAcronym)) {
      return res.status(400).json({ code: 400, message: "State and application must each contain one value" });
    }
    const state = String(req.query.state || "").trim().toLowerCase();
    const applicationAcronym = String(req.query.applicationAcronym || req.query.application || "").trim().toUpperCase();
    if (!TASK_STATES.includes(state)) return res.status(400).json({ code: 400, message: `State must be one of: ${TASK_STATES.join(", ")}` });
    if (applicationAcronym.length > 50) return res.status(400).json({ code: 400, message: "Invalid application acronym" });
    if (applicationAcronym && !/^[A-Z0-9_-]+$/.test(applicationAcronym)) return res.status(400).json({ code: 400, message: "Application acronym may contain only letters, numbers, hyphens, and underscores" });
    try {
      const applicationGroups = await Promise.all([
        checkGroup(req.user.id, "Project Lead"),
        checkGroup(req.user.id, "Project Manager"),
        checkGroup(req.user.id, "Developer"),
      ]);
      if (!applicationGroups.some(Boolean)) {
        return res.status(403).json({ code: 403, message: "Project Lead, Project Manager, or Developer access required" });
      }

      if (applicationAcronym) {
        const [applications] = await db.execute("SELECT App_ID FROM Application WHERE App_Acronym = ? LIMIT 1", [applicationAcronym]);
        if (!applications.length) return res.status(404).json({ code: 404, message: "Application not found" });
      }
      const parameters = [state];
      let applicationFilter = "";
      if (applicationAcronym) {
        applicationFilter = " AND t.Task_app_Acronym = ?";
        parameters.push(applicationAcronym);
      }
      const [tasks] = await db.execute(
        `SELECT t.Task_id AS task_id,
                t.Task_name AS task_name,
                t.Task_description AS task_description,
                t.Task_plan AS task_plan,
                t.Task_app_Acronym AS application_acronym,
                t.Task_state AS task_state,
                creator.username AS task_creator,
                owner.username AS task_owner,
                DATE_FORMAT(t.Task_createDate, '%Y-%m-%d %H:%i:%s') AS task_created_at
         FROM Task t
         INNER JOIN Users creator ON creator.id = t.Task_creator
         LEFT JOIN Users owner ON owner.id = t.Task_owner
         WHERE t.Task_state = ?${applicationFilter}
         ORDER BY t.Task_createDate DESC, t.Task_id`,
        parameters,
      );
      return res.json({ tasks, count: tasks.length, code: 200 });
    } catch (error) {
      console.error("GetTaskbyState API error:", error);
      return res.status(500).json({ code: 500, message: "Unable to retrieve tasks" });
    }
  });

  /** PromoteTask2Done: atomically promote a Doing task to Done and notify Project Leads. */
  app.patch("/api/PromoteTask2Done", requireBearerAuth, async (req, res) => {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ code: 400, message: "A JSON object request body is required" });
    }
    if (typeof (req.body.taskId ?? req.body.task_id) !== "string"
        || (req.body.note != null && typeof req.body.note !== "string")) {
      return res.status(400).json({ code: 400, message: "Task ID and note must be strings" });
    }
    const taskId = String(req.body.taskId || req.body.task_id || "").trim();
    const note = String(req.body.note || "").trim();
    if (!taskId || taskId.length > 101) return res.status(400).json({ code: 400, message: "A valid task ID is required" });
    if (note.length > 2000) return res.status(400).json({ code: 400, message: "Note must be 2000 characters or fewer" });

    let connection;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();
      const [tasks] = await connection.execute(
        `SELECT t.Task_id AS id, t.Task_name AS name, t.Task_state AS state,
                t.Task_notes AS notes, t.Task_app_Acronym AS applicationAcronym,
                a.App_Name AS applicationName, a.App_permit_Doing AS requiredRole
         FROM Task t
         INNER JOIN Application a ON a.App_Acronym = t.Task_app_Acronym
         WHERE t.Task_id = ? LIMIT 1 FOR UPDATE`,
        [taskId],
      );
      if (!tasks.length) {
        await connection.rollback();
        return res.status(404).json({ code: 404, message: "Task not found" });
      }
      if (!TASK_STATES.includes(tasks[0].state)) {
        await connection.rollback();
        return res.status(500).json({ code: 500, message: "Task contains an invalid workflow state" });
      }
      if (!allowedRoles.includes(tasks[0].requiredRole)) {
        await connection.rollback();
        return res.status(500).json({ code: 500, message: "Application contains an invalid workflow permission group" });
      }
      if (!(await checkGroup(req.user.id, tasks[0].requiredRole))) {
        await connection.rollback();
        return res.status(403).json({ code: 403, message: `${tasks[0].requiredRole} access required` });
      }
      if (tasks[0].state !== "doing") {
        await connection.rollback();
        return res.status(409).json({ code: 409, message: "Only tasks in Doing can be promoted to Done" });
      }

      const updatedNotes = addTransition(tasks[0].notes, "doing", "done", req.user, note);
      const [result] = await connection.execute(
        `UPDATE Task SET Task_state = 'done', Task_notes = ?
         WHERE Task_id = ? AND Task_state = 'doing'`,
        [updatedNotes, taskId],
      );
      if (result.affectedRows !== 1) {
        await connection.rollback();
        return res.status(409).json({ code: 409, message: "Task state changed during the request; retry with current data" });
      }
      await connection.commit();
      notifyTaskChanged(tasks[0].applicationAcronym, { id: taskId, state: "done" });

      setImmediate(async () => {
        try {
          const [projectLeads] = await db.execute(
            `SELECT email FROM Users
             WHERE is_active = TRUE
               AND JSON_CONTAINS(role, JSON_QUOTE('Project Lead'))`,
          );
          await sendTaskReadyForApproval({
            recipients: projectLeads.map((user) => user.email),
            taskName: tasks[0].name,
            applicationName: tasks[0].applicationName,
          });
        } catch (emailError) {
          console.error("PromoteTask2Done email error:", emailError);
        }
      });

      return res.json({ task_id: taskId, task_state: "done", code: 200 });
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {});
      console.error("PromoteTask2Done API error:", error);
      return res.status(500).json({ code: 500, message: "Unable to promote the task" });
    } finally {
      if (connection) connection.release();
    }
  });
}

module.exports = { registerApiRoutes };
