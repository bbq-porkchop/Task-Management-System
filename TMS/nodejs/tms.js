const { randomUUID } = require("crypto");
const db = require("./database");
const { requireAuth } = require("./auth");
const { UUID_PATTERN, allowedRoles, checkGroup, requireApplicationAccess } = require("./permissions");
const { sendTaskReadyForApproval } = require("./mailer");

const taskEventClients = new Map();

function notifyTaskChanged(applicationAcronym, task) {
  const clients = taskEventClients.get(applicationAcronym);
  if (!clients) return;
  const message = `event: task-changed\ndata: ${JSON.stringify({ task })}\n\n`;
  for (const response of clients) response.write(message);
}

function isValidDateString(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseTaskHistory(notes) {
  if (!notes) return [];

  try {
    const history = typeof notes === "string" ? JSON.parse(notes) : notes;
    if (!Array.isArray(history)) return [];
    return history.filter((entry) =>
      entry
      && typeof entry.state === "string"
      && typeof entry.transitionedBy === "string"
      && typeof entry.transitionedAt === "string",
    );
  } catch {
    return [];
  }
}

function addTaskHistoryEntry(notes, state, user, previousState = null, note = "") {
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

function addTaskNoteEntry(notes, state, user, note) {
  const history = parseTaskHistory(notes);
  const entry = {
    type: "note",
    state,
    note,
    transitionedBy: user.username,
    transitionedById: user.id,
    transitionedAt: new Date().toISOString(),
  };
  history.push(entry);
  return { notes: JSON.stringify(history), entry };
}


function registerTmsRoutes(app) {
  /** Stream committed task changes to browsers viewing one application's board. */
  app.get("/api/applications/:acronym/task-events", requireAuth, requireApplicationAccess, async (req, res) => {
    const acronym = String(req.params.acronym || "").trim();
    if (!acronym || acronym.length > 50) return res.status(400).json({ message: "Invalid application acronym" });

    try {
      const [applications] = await db.execute("SELECT App_ID FROM Application WHERE App_Acronym = ? LIMIT 1", [acronym]);
      if (!applications.length) return res.status(404).json({ message: "Application not found" });
    } catch (error) {
      console.error("Task event connection error:", error);
      return res.status(500).json({ message: "Unable to open task updates" });
    }

    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    res.write("event: connected\ndata: {}\n\n");

    const clients = taskEventClients.get(acronym) || new Set();
    clients.add(res);
    taskEventClients.set(acronym, clients);
    const heartbeat = setInterval(() => res.write(": keep-alive\n\n"), 25_000);

    req.on("close", () => {
      clearInterval(heartbeat);
      clients.delete(res);
      if (clients.size === 0) taskEventClients.delete(acronym);
    });
  });

  /** Return all applications to users who have an application role. */
  app.get("/api/applications", requireAuth, requireApplicationAccess, async (req, res) => {
    try {
      const [applications] = await db.execute(
        `SELECT App_ID AS id,
                a.App_Acronym AS acronym,
                a.App_Name AS name,
                a.App_Description AS description,
                COUNT(t.Task_id) AS taskCount,
                DATE_FORMAT(a.App_startDate, '%Y-%m-%d') AS startDate,
                DATE_FORMAT(a.App_endDate, '%Y-%m-%d') AS endDate,
                a.App_permit_Open AS permitOpen,
                a.App_permit_toDoList AS permitToDo,
                a.App_permit_Doing AS permitDoing,
                a.App_permit_Done AS permitDone
         FROM Application a
         LEFT JOIN Task t ON t.Task_app_Acronym = a.App_Acronym
         GROUP BY a.App_ID, a.App_Acronym, a.App_Name, a.App_Description,
                  a.App_startDate, a.App_endDate, a.App_permit_Open,
                  a.App_permit_toDoList, a.App_permit_Doing, a.App_permit_Done
         ORDER BY a.App_Acronym`,
      );
  
      return res.json({
        applications: applications.map((application) => ({
          ...application,
          taskCount: Number(application.taskCount),
        })),
      });
    } catch (error) {
      console.error("Application list database error:", error);
      return res.status(500).json({ message: "Unable to load applications at this time" });
    }
  });
  
  /** Create an application. Only Project Leads may perform this operation. */
  app.post("/api/applications", requireAuth, async (req, res) => {
    try {
      if (!(await checkGroup(req.user.id, "Project Lead"))) {
        return res.status(403).json({ message: "Project Lead access required" });
      }
    } catch (error) {
      console.error("Application permission check error:", error);
      return res.status(500).json({ message: "Unable to verify application privileges" });
    }
  
    const name = String(req.body.name || "").trim();
    const acronym = String(req.body.acronym || "").trim().toUpperCase();
    const description = String(req.body.description || "").trim();
    const startDate = String(req.body.startDate || "");
    const endDate = String(req.body.endDate || "");
  
    if (!name || name.length > 100) return res.status(400).json({ message: "Application name is required and must be 100 characters or fewer" });
    if (!acronym || acronym.length > 50) return res.status(400).json({ message: "Acronym is required and must be 50 characters or fewer" });
    if (!/^[A-Z0-9_-]+$/.test(acronym)) return res.status(400).json({ message: "Acronym may contain only letters, numbers, hyphens, and underscores" });
    if (!description) return res.status(400).json({ message: "Description is required" });
    if (!isValidDateString(startDate) || !isValidDateString(endDate)) return res.status(400).json({ message: "Valid start and end dates are required" });
    if (endDate < startDate) return res.status(400).json({ message: "End date cannot be earlier than start date" });
  
    const applicationId = randomUUID();
    let connection;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();
  
      const [projectLeads] = await connection.execute(
        `SELECT id FROM Users
         WHERE id = ? AND is_active = TRUE
           AND JSON_CONTAINS(role, JSON_QUOTE('Project Lead'))
         LIMIT 1
         FOR UPDATE`,
        [req.user.id],
      );
      if (!projectLeads.length) {
        await connection.rollback();
        return res.status(403).json({ message: "Project Lead access required" });
      }
  
      const [duplicates] = await connection.execute(
        `SELECT App_ID FROM Application
         WHERE App_Acronym = ?
         FOR UPDATE`,
        [acronym],
      );
      if (duplicates.length) {
        await connection.rollback();
        return res.status(409).json({ message: "Application acronym is already in use" });
      }
  
      await connection.execute(
        `INSERT INTO Application (
           App_ID, App_Acronym, App_Name, App_Description, App_Rnumber,
           App_startDate, App_endDate, App_permit_Open,
           App_permit_toDoList, App_permit_Doing, App_permit_Done
         ) VALUES (?, ?, ?, ?, 0, ?, ?, 'Project Manager', 'Developer', 'Developer', 'Project Lead')`,
        [applicationId, acronym, name, description, startDate, endDate],
      );
  
      await connection.commit();
      return res.status(201).json({
        application: {
          id: applicationId,
          acronym,
          name,
          description,
          taskCount: 0,
          startDate,
          endDate,
          permitOpen: "Project Manager",
          permitToDo: "Developer",
          permitDoing: "Developer",
          permitDone: "Project Lead",
        },
      });
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {});
      if (error.code === "ER_DUP_ENTRY") {
        return res.status(409).json({ message: "Application acronym is already in use" });
      }
      console.error("Create application database error:", error);
      return res.status(500).json({ message: "Unable to create the application" });
    } finally {
      if (connection) connection.release();
    }
  });
  
  /** Update an application. Only Project Leads may perform this operation. */
  app.patch("/api/applications/:id", requireAuth, async (req, res) => {
    const applicationId = req.params.id;
    if (!UUID_PATTERN.test(applicationId)) return res.status(400).json({ message: "Invalid application ID" });
  
    try {
      if (!(await checkGroup(req.user.id, "Project Lead"))) {
        return res.status(403).json({ message: "Project Lead access required" });
      }
    } catch (error) {
      console.error("Application permission check error:", error);
      return res.status(500).json({ message: "Unable to verify application privileges" });
    }
  
    const name = String(req.body.name || "").trim();
    const acronym = String(req.body.acronym || "").trim().toUpperCase();
    const description = String(req.body.description || "").trim();
    const startDate = String(req.body.startDate || "");
    const endDate = String(req.body.endDate || "");
  
    if (!name || name.length > 100) return res.status(400).json({ message: "Application name is required and must be 100 characters or fewer" });
    if (!acronym || acronym.length > 50) return res.status(400).json({ message: "Acronym is required and must be 50 characters or fewer" });
    if (!/^[A-Z0-9_-]+$/.test(acronym)) return res.status(400).json({ message: "Acronym may contain only letters, numbers, hyphens, and underscores" });
    if (!description) return res.status(400).json({ message: "Description is required" });
    if (!isValidDateString(startDate) || !isValidDateString(endDate)) return res.status(400).json({ message: "Valid start and end dates are required" });
    if (endDate < startDate) return res.status(400).json({ message: "End date cannot be earlier than start date" });
  
    let connection;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();
  
      const [projectLeads] = await connection.execute(
        `SELECT id FROM Users
         WHERE id = ? AND is_active = TRUE
           AND JSON_CONTAINS(role, JSON_QUOTE('Project Lead'))
         LIMIT 1
         FOR UPDATE`,
        [req.user.id],
      );
      if (!projectLeads.length) {
        await connection.rollback();
        return res.status(403).json({ message: "Project Lead access required" });
      }
  
      const [applications] = await connection.execute(
        `SELECT App_ID AS id, App_Rnumber AS runningNumber,
                App_permit_Open AS permitOpen,
                App_permit_toDoList AS permitToDo,
                App_permit_Doing AS permitDoing,
                App_permit_Done AS permitDone
         FROM Application
         WHERE App_ID = ?
         LIMIT 1
         FOR UPDATE`,
        [applicationId],
      );
      if (!applications.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Application not found" });
      }
  
      const [duplicates] = await connection.execute(
        `SELECT App_ID FROM Application
         WHERE App_Acronym = ? AND App_ID <> ?
         FOR UPDATE`,
        [acronym, applicationId],
      );
      if (duplicates.length) {
        await connection.rollback();
        return res.status(409).json({ message: "Application acronym is already in use" });
      }
  
      await connection.execute(
        `UPDATE Application
         SET App_Acronym = ?, App_Name = ?, App_Description = ?,
             App_startDate = ?, App_endDate = ?
         WHERE App_ID = ?`,
        [acronym, name, description, startDate, endDate, applicationId],
      );
  
      const [taskCounts] = await connection.execute(
        `SELECT COUNT(*) AS taskCount FROM Task WHERE Task_app_Acronym = ?`,
        [acronym],
      );
  
      await connection.commit();
      const currentApplication = applications[0];
      return res.json({
        application: {
          id: applicationId,
          acronym,
          name,
          description,
          taskCount: Number(taskCounts[0].taskCount),
          startDate,
          endDate,
          permitOpen: currentApplication.permitOpen,
          permitToDo: currentApplication.permitToDo,
          permitDoing: currentApplication.permitDoing,
          permitDone: currentApplication.permitDone,
        },
      });
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {});
      if (error.code === "ER_DUP_ENTRY") {
        return res.status(409).json({ message: "Application acronym is already in use" });
      }
      console.error("Update application database error:", error);
      return res.status(500).json({ message: "Unable to update the application" });
    } finally {
      if (connection) connection.release();
    }
  });
  
  /** Create a plan within an application. Only Project Managers may perform this operation. */
  app.post("/api/applications/:acronym/plans", requireAuth, async (req, res) => {
    const applicationAcronym = String(req.params.acronym || "").trim();
    if (!applicationAcronym || applicationAcronym.length > 50) return res.status(400).json({ message: "Invalid application acronym" });
  
    try {
      if (!(await checkGroup(req.user.id, "Project Manager"))) {
        return res.status(403).json({ message: "Project Manager access required" });
      }
    } catch (error) {
      console.error("Plan permission check error:", error);
      return res.status(500).json({ message: "Unable to verify plan privileges" });
    }
  
    const name = String(req.body.name || "").trim();
    const startDate = String(req.body.startDate || "");
    const endDate = String(req.body.endDate || "");
    if (!name || name.length > 100) return res.status(400).json({ message: "Plan name is required and must be 100 characters or fewer" });
    if (!isValidDateString(startDate) || !isValidDateString(endDate)) return res.status(400).json({ message: "Valid start and end dates are required" });
    if (endDate < startDate) return res.status(400).json({ message: "End date cannot be earlier than start date" });
  
    const planId = randomUUID();
    let connection;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();
  
      const [projectManagers] = await connection.execute(
        `SELECT id FROM Users
         WHERE id = ? AND is_active = TRUE
           AND JSON_CONTAINS(role, JSON_QUOTE('Project Manager'))
         LIMIT 1
         FOR UPDATE`,
        [req.user.id],
      );
      if (!projectManagers.length) {
        await connection.rollback();
        return res.status(403).json({ message: "Project Manager access required" });
      }
  
      const [applications] = await connection.execute(
        `SELECT App_Acronym,
                DATE_FORMAT(App_startDate, '%Y-%m-%d') AS startDate,
                DATE_FORMAT(App_endDate, '%Y-%m-%d') AS endDate
         FROM Application
         WHERE App_Acronym = ?
         LIMIT 1
         FOR UPDATE`,
        [applicationAcronym],
      );
      if (!applications.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Application not found" });
      }
      if (startDate < applications[0].startDate || endDate > applications[0].endDate) {
        await connection.rollback();
        return res.status(400).json({
          message: `Plan dates must be within the application date range (${applications[0].startDate} to ${applications[0].endDate})`,
        });
      }
  
      const [duplicates] = await connection.execute(
        `SELECT Plan_ID FROM Plan WHERE Plan_MVP_name = ? FOR UPDATE`,
        [name],
      );
      if (duplicates.length) {
        await connection.rollback();
        return res.status(409).json({ message: "Plan name is already in use" });
      }
  
      await connection.execute(
        `INSERT INTO Plan (Plan_ID, Plan_MVP_name, Plan_startDate, Plan_endDate, Plan_app_Acronym)
         VALUES (?, ?, ?, ?, ?)`,
        [planId, name, startDate, endDate, applicationAcronym],
      );
      await connection.commit();
      return res.status(201).json({ plan: { id: planId, name, startDate, endDate, totalTasks: 0 } });
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {});
      if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Plan name is already in use" });
      console.error("Create plan database error:", error);
      return res.status(500).json({ message: "Unable to create the plan" });
    } finally {
      if (connection) connection.release();
    }
  });
  
  /** Update a plan. Only Project Managers may perform this operation. */
  app.patch("/api/plans/:id", requireAuth, async (req, res) => {
    const planId = req.params.id;
    if (!UUID_PATTERN.test(planId)) return res.status(400).json({ message: "Invalid plan ID" });
  
    try {
      if (!(await checkGroup(req.user.id, "Project Manager"))) {
        return res.status(403).json({ message: "Project Manager access required" });
      }
    } catch (error) {
      console.error("Plan permission check error:", error);
      return res.status(500).json({ message: "Unable to verify plan privileges" });
    }
  
    const name = String(req.body.name || "").trim();
    const startDate = String(req.body.startDate || "");
    const endDate = String(req.body.endDate || "");
    if (!name || name.length > 100) return res.status(400).json({ message: "Plan name is required and must be 100 characters or fewer" });
    if (!isValidDateString(startDate) || !isValidDateString(endDate)) return res.status(400).json({ message: "Valid start and end dates are required" });
    if (endDate < startDate) return res.status(400).json({ message: "End date cannot be earlier than start date" });
  
    let connection;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();
  
      const [projectManagers] = await connection.execute(
        `SELECT id FROM Users
         WHERE id = ? AND is_active = TRUE
           AND JSON_CONTAINS(role, JSON_QUOTE('Project Manager'))
         LIMIT 1
         FOR UPDATE`,
        [req.user.id],
      );
      if (!projectManagers.length) {
        await connection.rollback();
        return res.status(403).json({ message: "Project Manager access required" });
      }
  
      const [plans] = await connection.execute(
        `SELECT p.Plan_ID AS id, p.Plan_MVP_name AS name,
                p.Plan_app_Acronym AS applicationAcronym,
                DATE_FORMAT(a.App_startDate, '%Y-%m-%d') AS applicationStartDate,
                DATE_FORMAT(a.App_endDate, '%Y-%m-%d') AS applicationEndDate
         FROM Plan p
         INNER JOIN Application a ON a.App_Acronym = p.Plan_app_Acronym
         WHERE p.Plan_ID = ?
         LIMIT 1
         FOR UPDATE`,
        [planId],
      );
      if (!plans.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Plan not found" });
      }
      if (startDate < plans[0].applicationStartDate || endDate > plans[0].applicationEndDate) {
        await connection.rollback();
        return res.status(400).json({
          message: `Plan dates must be within the application date range (${plans[0].applicationStartDate} to ${plans[0].applicationEndDate})`,
        });
      }
  
      const [duplicates] = await connection.execute(
        `SELECT Plan_ID FROM Plan WHERE Plan_MVP_name = ? AND Plan_ID <> ? FOR UPDATE`,
        [name, planId],
      );
      if (duplicates.length) {
        await connection.rollback();
        return res.status(409).json({ message: "Plan name is already in use" });
      }
  
      await connection.execute(
        `UPDATE Plan
         SET Plan_MVP_name = ?, Plan_startDate = ?, Plan_endDate = ?
         WHERE Plan_ID = ?`,
        [name, startDate, endDate, planId],
      );
      const [taskCounts] = await connection.execute(
        `SELECT COUNT(*) AS totalTasks FROM Task
         WHERE Task_plan = ? AND Task_app_Acronym = ?`,
        [name, plans[0].applicationAcronym],
      );
      await connection.commit();
      return res.json({ plan: { id: planId, name, startDate, endDate, totalTasks: Number(taskCounts[0].totalTasks) } });
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {});
      if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Plan name is already in use" });
      console.error("Update plan database error:", error);
      return res.status(500).json({ message: "Unable to update the plan" });
    } finally {
      if (connection) connection.release();
    }
  });
  
  /** Create a task and allocate its application-scoped running number atomically. */
  app.post("/api/applications/:acronym/tasks", requireAuth, async (req, res) => {
    const applicationAcronym = String(req.params.acronym || "").trim();
    const name = String(req.body.name || "").trim();
    const description = String(req.body.description || "").trim();
    const planName = req.body.planName == null || req.body.planName === "" ? null : String(req.body.planName).trim();
  
    if (!applicationAcronym || applicationAcronym.length > 50) return res.status(400).json({ message: "Invalid application acronym" });
    if (!name || name.length > 100) return res.status(400).json({ message: "Task name is required and must be 100 characters or fewer" });
    if (planName && planName.length > 100) return res.status(400).json({ message: "Invalid plan name" });
  
    try {
      if (!(await checkGroup(req.user.id, "Project Lead"))) {
        return res.status(403).json({ message: "Project Lead access required" });
      }
    } catch (error) {
      console.error("Task permission check error:", error);
      return res.status(500).json({ message: "Unable to verify task privileges" });
    }
  
    let connection;
    try {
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
        return res.status(403).json({ message: "Project Lead access required" });
      }
  
      const [applications] = await connection.execute(
        `SELECT App_ID AS id, App_Acronym AS acronym, App_Rnumber AS runningNumber
         FROM Application WHERE App_Acronym = ? LIMIT 1 FOR UPDATE`,
        [applicationAcronym],
      );
      if (!applications.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Application not found" });
      }
  
      if (planName) {
        const [matchingPlans] = await connection.execute(
          `SELECT Plan_ID FROM Plan
           WHERE Plan_MVP_name = ? AND Plan_app_Acronym = ?
           LIMIT 1 FOR UPDATE`,
          [planName, applicationAcronym],
        );
        if (!matchingPlans.length) {
          await connection.rollback();
          return res.status(400).json({ message: "Select a plan belonging to this application" });
        }
      }
  
      const [duplicates] = await connection.execute(
        `SELECT Task_id FROM Task WHERE Task_name = ? LIMIT 1 FOR UPDATE`,
        [name],
      );
      if (duplicates.length) {
        await connection.rollback();
        return res.status(409).json({ message: "Task name is already in use" });
      }
  
      const nextRunningNumber = Number(applications[0].runningNumber) + 1;
      const taskId = `${applications[0].acronym}_${nextRunningNumber}`;
      const initialNotes = addTaskHistoryEntry(null, "open", req.user);
      await connection.execute(
        `INSERT INTO Task
           (Task_id, Task_name, Task_description, Task_notes, Task_plan,
            Task_app_Acronym, Task_state, Task_creator, Task_owner, Task_createDate)
          VALUES (?, ?, ?, ?, ?, ?, 'open', ?, NULL, CURRENT_TIMESTAMP)`,
        [taskId, name, description, initialNotes, planName, applicationAcronym, req.user.id],
      );
      await connection.execute(
        `UPDATE Application SET App_Rnumber = ? WHERE App_ID = ?`,
        [nextRunningNumber, applications[0].id],
      );
      const [createdTasks] = await connection.execute(
        `SELECT Task_id AS id, Task_name AS name, Task_description AS description,
                Task_plan AS planName, Task_state AS state,
                DATE_FORMAT(Task_createDate, '%Y-%m-%d') AS createDate,
                NULL AS ownerName
         FROM Task WHERE Task_id = ? LIMIT 1`,
        [taskId],
      );
      await connection.commit();
      notifyTaskChanged(applicationAcronym, createdTasks[0]);
      return res.status(201).json({ task: createdTasks[0] });
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {});
      if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Task name or generated task ID is already in use" });
      console.error("Create task database error:", error);
      return res.status(500).json({ message: "Unable to create the task" });
    } finally {
      if (connection) connection.release();
    }
  });
  
  /** Update only a task's editable fields. Workflow and audit fields remain unchanged. */
  app.patch("/api/tasks/:taskId", requireAuth, async (req, res) => {
    const taskId = String(req.params.taskId || "").trim();
    const name = String(req.body.name || "").trim();
    const description = String(req.body.description || "").trim();
    const planName = req.body.planName == null || req.body.planName === "" ? null : String(req.body.planName).trim();
  
    if (!taskId || taskId.length > 101) return res.status(400).json({ message: "Invalid task ID" });
    if (!name || name.length > 100) return res.status(400).json({ message: "Task name is required and must be 100 characters or fewer" });
    if (planName && planName.length > 100) return res.status(400).json({ message: "Invalid plan name" });
  
    try {
      if (!(await checkGroup(req.user.id, "Project Lead"))) {
        return res.status(403).json({ message: "Project Lead access required" });
      }
    } catch (error) {
      console.error("Task permission check error:", error);
      return res.status(500).json({ message: "Unable to verify task privileges" });
    }
  
    let connection;
    try {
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
        return res.status(403).json({ message: "Project Lead access required" });
      }
  
      const [tasks] = await connection.execute(
        `SELECT Task_id AS id, Task_app_Acronym AS applicationAcronym
         FROM Task WHERE Task_id = ? LIMIT 1 FOR UPDATE`,
        [taskId],
      );
      if (!tasks.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Task not found" });
      }
  
      if (planName) {
        const [matchingPlans] = await connection.execute(
          `SELECT Plan_ID FROM Plan
           WHERE Plan_MVP_name = ? AND Plan_app_Acronym = ?
           LIMIT 1 FOR UPDATE`,
          [planName, tasks[0].applicationAcronym],
        );
        if (!matchingPlans.length) {
          await connection.rollback();
          return res.status(400).json({ message: "Select a plan belonging to this application" });
        }
      }
  
      const [duplicates] = await connection.execute(
        `SELECT Task_id FROM Task WHERE Task_name = ? AND Task_id <> ? LIMIT 1 FOR UPDATE`,
        [name, taskId],
      );
      if (duplicates.length) {
        await connection.rollback();
        return res.status(409).json({ message: "Task name is already in use" });
      }
  
      await connection.execute(
        `UPDATE Task SET Task_name = ?, Task_description = ?, Task_plan = ?
         WHERE Task_id = ?`,
        [name, description, planName, taskId],
      );
      const [updatedTasks] = await connection.execute(
        `SELECT t.Task_id AS id, t.Task_name AS name, t.Task_description AS description,
                t.Task_plan AS planName, t.Task_state AS state,
                DATE_FORMAT(t.Task_createDate, '%Y-%m-%d') AS createDate,
                owner.username AS ownerName
         FROM Task t
         LEFT JOIN Users owner ON owner.id = t.Task_owner
         WHERE t.Task_id = ? LIMIT 1`,
        [taskId],
      );
      await connection.commit();
      notifyTaskChanged(tasks[0].applicationAcronym, updatedTasks[0]);
      return res.json({ task: updatedTasks[0] });
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {});
      if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Task name is already in use" });
      console.error("Update task database error:", error);
      return res.status(500).json({ message: "Unable to update the task" });
    } finally {
      if (connection) connection.release();
    }
  });
  
  /** Release an Open task to To Do using the application's configured Open permission. */
  app.patch("/api/tasks/:taskId/release", requireAuth, requireApplicationAccess, async (req, res) => {
    const taskId = String(req.params.taskId || "").trim();
    const note = String(req.body.note || "").trim();
    if (!taskId || taskId.length > 101) return res.status(400).json({ message: "Invalid task ID" });
    if (note.length > 2000) return res.status(400).json({ message: "A transition note must be 2000 characters or fewer" });
  
    let requiredRole;
    try {
      const [permissionRows] = await db.execute(
        `SELECT a.App_permit_Open AS requiredRole
         FROM Task t
         INNER JOIN Application a ON a.App_Acronym = t.Task_app_Acronym
         WHERE t.Task_id = ?
         LIMIT 1`,
        [taskId],
      );
      if (!permissionRows.length) return res.status(404).json({ message: "Task not found" });
  
      requiredRole = permissionRows[0].requiredRole;
      if (!allowedRoles.includes(requiredRole)) {
        return res.status(500).json({ message: "Application contains an invalid workflow permission group" });
      }
      if (!(await checkGroup(req.user.id, requiredRole))) {
        return res.status(403).json({ message: `${requiredRole} access required to release this task` });
      }
    } catch (error) {
      console.error("Release task permission check error:", error);
      return res.status(500).json({ message: "Unable to verify task release privileges" });
    }
  
    let connection;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();
  
      const [tasks] = await connection.execute(
        `SELECT t.Task_id AS id, t.Task_state AS state, t.Task_notes AS notes,
                t.Task_plan AS planName,
                t.Task_app_Acronym AS applicationAcronym,
                a.App_permit_Open AS requiredRole
         FROM Task t
         INNER JOIN Application a ON a.App_Acronym = t.Task_app_Acronym
         WHERE t.Task_id = ?
         LIMIT 1 FOR UPDATE`,
        [taskId],
      );
      if (!tasks.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Task not found" });
      }
      if (!allowedRoles.includes(tasks[0].requiredRole)) {
        await connection.rollback();
        return res.status(500).json({ message: "Application contains an invalid workflow permission group" });
      }
      if (tasks[0].requiredRole !== requiredRole || !(await checkGroup(req.user.id, tasks[0].requiredRole))) {
        await connection.rollback();
        return res.status(403).json({ message: `${tasks[0].requiredRole} access required to release this task` });
      }
      if (tasks[0].state !== "open") {
        await connection.rollback();
        return res.status(409).json({ message: "Only tasks in Open can be released" });
      }
      if (!tasks[0].planName) {
        await connection.rollback();
        return res.status(409).json({ message: "Assign the task to a plan before releasing it" });
      }
  
      const updatedNotes = addTaskHistoryEntry(tasks[0].notes, "todo", req.user, tasks[0].state, note);
      await connection.execute(
        `UPDATE Task SET Task_state = 'todo', Task_notes = ?
         WHERE Task_id = ? AND Task_state = 'open'`,
        [updatedNotes, taskId],
      );
      await connection.commit();
      const updatedTask = { id: taskId, state: "todo" };
      notifyTaskChanged(tasks[0].applicationAcronym, updatedTask);
      return res.json({ task: updatedTask });
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {});
      console.error("Release task database error:", error);
      return res.status(500).json({ message: "Unable to release the task" });
    } finally {
      if (connection) connection.release();
    }
  });
  
  /** Start, drop, or request review for a task using its application's workflow permissions. */
  app.patch("/api/tasks/:taskId/workflow", requireAuth, requireApplicationAccess, async (req, res) => {
    const taskId = String(req.params.taskId || "").trim();
    const action = String(req.body.action || "");
    const note = String(req.body.note || "").trim();
    const transitions = {
      start: { from: "todo", to: "doing", permissionColumn: "App_permit_toDoList", owner: "self" },
      drop: { from: "doing", to: "todo", permissionColumn: "App_permit_Doing", owner: "none" },
      "request-review": { from: "doing", to: "done", permissionColumn: "App_permit_Doing", owner: "keep" },
      approve: { from: "done", to: "closed", permissionColumn: "App_permit_Done", owner: "keep" },
      reject: { from: "done", to: "doing", permissionColumn: "App_permit_Done", owner: "keep" },
    };
    const transition = transitions[action];
  
    if (!taskId || taskId.length > 101) return res.status(400).json({ message: "Invalid task ID" });
    if (!transition) return res.status(400).json({ message: "Invalid task workflow action" });
    if (note.length > 2000) return res.status(400).json({ message: "A transition note must be 2000 characters or fewer" });
  
    let requiredRole;
    try {
      const [permissionRows] = await db.execute(
        `SELECT a.${transition.permissionColumn} AS requiredRole
         FROM Task t
         INNER JOIN Application a ON a.App_Acronym = t.Task_app_Acronym
         WHERE t.Task_id = ? LIMIT 1`,
        [taskId],
      );
      if (!permissionRows.length) return res.status(404).json({ message: "Task not found" });
  
      requiredRole = permissionRows[0].requiredRole;
      if (!allowedRoles.includes(requiredRole)) {
        return res.status(500).json({ message: "Application contains an invalid workflow permission group" });
      }
      if (!(await checkGroup(req.user.id, requiredRole))) {
        return res.status(403).json({ message: `${requiredRole} access required for this task action` });
      }
    } catch (error) {
      console.error("Task workflow permission check error:", error);
      return res.status(500).json({ message: "Unable to verify task workflow privileges" });
    }
  
    let connection;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();
  
      const [tasks] = await connection.execute(
        `SELECT t.Task_id AS id, t.Task_name AS name, t.Task_state AS state, t.Task_notes AS notes,
                t.Task_app_Acronym AS applicationAcronym,
                a.App_Name AS applicationName,
                a.${transition.permissionColumn} AS requiredRole
         FROM Task t
         INNER JOIN Application a ON a.App_Acronym = t.Task_app_Acronym
         WHERE t.Task_id = ? LIMIT 1 FOR UPDATE`,
        [taskId],
      );
      if (!tasks.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Task not found" });
      }
      if (!allowedRoles.includes(tasks[0].requiredRole)) {
        await connection.rollback();
        return res.status(500).json({ message: "Application contains an invalid workflow permission group" });
      }
      if (tasks[0].requiredRole !== requiredRole || !(await checkGroup(req.user.id, tasks[0].requiredRole))) {
        await connection.rollback();
        return res.status(403).json({ message: `${tasks[0].requiredRole} access required for this task action` });
      }
      if (tasks[0].state !== transition.from) {
        await connection.rollback();
        return res.status(409).json({ message: `This task is no longer in ${transition.from}` });
      }
  
      const updatedNotes = addTaskHistoryEntry(tasks[0].notes, transition.to, req.user, transition.from, note);
      const ownerSql = transition.owner === "self"
        ? ", Task_owner = ?"
        : transition.owner === "none" ? ", Task_owner = NULL" : "";
      const updateParameters = transition.owner === "self"
        ? [transition.to, updatedNotes, req.user.id, taskId, transition.from]
        : [transition.to, updatedNotes, taskId, transition.from];
      await connection.execute(
        `UPDATE Task SET Task_state = ?, Task_notes = ?${ownerSql}
         WHERE Task_id = ? AND Task_state = ?`,
        updateParameters,
      );
  
      const [updatedTasks] = await connection.execute(
        `SELECT t.Task_id AS id, t.Task_state AS state, owner.username AS ownerName
         FROM Task t
         LEFT JOIN Users owner ON owner.id = t.Task_owner
         WHERE t.Task_id = ? LIMIT 1`,
        [taskId],
      );
      await connection.commit();
      notifyTaskChanged(tasks[0].applicationAcronym, updatedTasks[0]);
      if (transition.to === "done") {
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
            console.error("Task approval email error:", emailError);
          }
        });
      }
      return res.json({ task: updatedTasks[0] });
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {});
      console.error("Task workflow database error:", error);
      return res.status(500).json({ message: "Unable to update the task workflow" });
    } finally {
      if (connection) connection.release();
    }
  });
  
  /** Append a user note to Task_notes with its current state, author, and timestamp. */
  app.post("/api/tasks/:taskId/notes", requireAuth, requireApplicationAccess, async (req, res) => {
    const taskId = String(req.params.taskId || "").trim();
    const note = String(req.body.note || "").trim();
    if (!taskId || taskId.length > 101) return res.status(400).json({ message: "Invalid task ID" });
    if (!note || note.length > 2000) return res.status(400).json({ message: "Note is required and must be 2000 characters or fewer" });

    let connection;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();

      const [tasks] = await connection.execute(
        `SELECT Task_id AS id, Task_state AS state, Task_notes AS notes, Task_owner AS ownerId
         FROM Task
         WHERE Task_id = ?
         LIMIT 1 FOR UPDATE`,
        [taskId],
      );
      if (!tasks.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Task not found" });
      }

      const [isProjectLead, isProjectManager, isDeveloper] = await Promise.all([
        checkGroup(req.user.id, "Project Lead"),
        checkGroup(req.user.id, "Project Manager"),
        checkGroup(req.user.id, "Developer"),
      ]);
      const canAddNote = isProjectLead || isProjectManager || (isDeveloper && tasks[0].ownerId === req.user.id);
      if (!canAddNote) {
        await connection.rollback();
        return res.status(403).json({ message: "Only Project Leads, Project Managers, or the assigned Developer can add notes" });
      }

      const result = addTaskNoteEntry(tasks[0].notes, tasks[0].state, req.user, note);
      await connection.execute("UPDATE Task SET Task_notes = ? WHERE Task_id = ?", [result.notes, taskId]);
      await connection.commit();
      return res.status(201).json({ entry: result.entry });
    } catch (error) {
      if (connection) await connection.rollback().catch(() => {});
      console.error("Add task note database error:", error);
      return res.status(500).json({ message: "Unable to add the task note" });
    } finally {
      if (connection) connection.release();
    }
  });

  /** Return the state-transition and note history stored in Task_notes. */
  app.get("/api/tasks/:taskId/history", requireAuth, requireApplicationAccess, async (req, res) => {
    const taskId = String(req.params.taskId || "").trim();
    if (!taskId || taskId.length > 101) return res.status(400).json({ message: "Invalid task ID" });
  
    try {
      const [tasks] = await db.execute(
        `SELECT Task_id AS id, Task_name AS name, Task_notes AS notes, Task_owner AS ownerId
         FROM Task WHERE Task_id = ? LIMIT 1`,
        [taskId],
      );
      if (!tasks.length) return res.status(404).json({ message: "Task not found" });

      const [isProjectLead, isProjectManager, isDeveloper] = await Promise.all([
        checkGroup(req.user.id, "Project Lead"),
        checkGroup(req.user.id, "Project Manager"),
        checkGroup(req.user.id, "Developer"),
      ]);
      const canAddNote = isProjectLead || isProjectManager || (isDeveloper && tasks[0].ownerId === req.user.id);
      let previousState = null;
      const history = parseTaskHistory(tasks[0].notes).map((entry) => {
        if (entry.type === "note") return entry;
        const normalized = {
          ...entry,
          type: "transition",
          previousState: entry.previousState ?? previousState,
        };
        previousState = entry.state;
        return normalized;
      }).reverse();
  
      return res.json({
        task: { id: tasks[0].id, name: tasks[0].name },
        history,
        canAddNote,
      });
    } catch (error) {
      console.error("Task history database error:", error);
      return res.status(500).json({ message: "Unable to load task history" });
    }
  });
  
  /** Return one application's plans and tasks. */
  app.get("/api/applications/:acronym/plans-tasks", requireAuth, requireApplicationAccess, async (req, res) => {
    const acronym = String(req.params.acronym || "").trim();
    if (!acronym || acronym.length > 50) {
      return res.status(400).json({ message: "Invalid application acronym" });
    }
  
    try {
      const [applications] = await db.execute(
        `SELECT App_ID AS id, App_Acronym AS acronym, App_Name AS name,
                DATE_FORMAT(App_startDate, '%Y-%m-%d') AS startDate,
                DATE_FORMAT(App_endDate, '%Y-%m-%d') AS endDate,
                App_permit_Open AS permitOpen,
                App_permit_toDoList AS permitToDo,
                App_permit_Doing AS permitDoing,
                App_permit_Done AS permitDone
         FROM Application
         WHERE App_Acronym = ?
         LIMIT 1`,
        [acronym],
      );
  
      if (!applications.length) {
        return res.status(404).json({ message: "Application not found" });
      }
  
      const [[plans], [tasks]] = await Promise.all([
        db.execute(
          `SELECT p.Plan_ID AS id,
                  p.Plan_MVP_name AS name,
                  DATE_FORMAT(p.Plan_startDate, '%Y-%m-%d') AS startDate,
                  DATE_FORMAT(p.Plan_endDate, '%Y-%m-%d') AS endDate,
                  COUNT(t.Task_id) AS totalTasks
           FROM Plan p
           LEFT JOIN Task t
             ON t.Task_plan = p.Plan_MVP_name
            AND t.Task_app_Acronym = p.Plan_app_Acronym
           WHERE p.Plan_app_Acronym = ?
           GROUP BY p.Plan_ID, p.Plan_MVP_name, p.Plan_startDate, p.Plan_endDate
           ORDER BY p.Plan_startDate, p.Plan_MVP_name`,
          [acronym],
        ),
        db.execute(
          `SELECT t.Task_id AS id,
                  t.Task_name AS name,
                  t.Task_description AS description,
                  t.Task_plan AS planName,
                  t.Task_state AS state,
                  DATE_FORMAT(t.Task_createDate, '%Y-%m-%d') AS createDate,
                  owner.username AS ownerName
           FROM Task t
           LEFT JOIN Users owner ON owner.id = t.Task_owner
           WHERE t.Task_app_Acronym = ?
           ORDER BY t.Task_createDate DESC, t.Task_name`,
          [acronym],
        ),
      ]);
  
      return res.json({
        application: applications[0],
        plans: plans.map((plan) => ({ ...plan, totalTasks: Number(plan.totalTasks) })),
        tasks,
      });
    } catch (error) {
      console.error("Plans and tasks database error:", error);
      return res.status(500).json({ message: "Unable to load plans and tasks at this time" });
    }
  });
  
  
}

module.exports = { notifyTaskChanged, registerTmsRoutes };
