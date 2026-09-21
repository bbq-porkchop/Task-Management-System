require("dotenv").config();

const argon2 = require("argon2");
const cookieParser = require("cookie-parser");
const { randomUUID } = require("crypto");
const db = require("./database");
const { clearAuthCookie, createAuthToken, requireAuth, setAuthCookie } = require("./auth");
const path = require("path");
const express = require("express");
const app = express();
const port = Number(process.env.PORT || 3000);
const frontendDirectory = path.join(__dirname, "..", "frontend", "dist");
const allowedRoles = ["Admin", "Project Lead", "Project Manager", "Developer"];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const argon2Options = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};
//stores SSE connections by uuid
const authEventClients = new Map();

//called after a user is edited
function notifyAuthChanged(user) {
  const clients = authEventClients.get(user.id); //get all active connection of changed user
  if (!clients) return;

  const message = `event: auth-changed\ndata: ${JSON.stringify({
    //send updated user if still active, else null since logging out
    loggedOut: !user.isActive,
    user: user.isActive ? user : null,
  })}\n\n`;

  for (const client of clients) {
    //send to all connections of user
    client.roles = user.roles;
    client.response.write(message);
    if (!user.isActive) client.response.end();
  }

  if (!user.isActive) authEventClients.delete(user.id);
}

//Push user-management changes to every currently connected administrator.
function notifyUserUpdated(user, updatedByUserId) {
  const message = `event: user-updated\ndata: ${JSON.stringify({ user, updatedByUserId })}\n\n`;

  for (const clients of authEventClients.values()) {
    for (const client of clients) {
      if (client.roles.includes("Admin")) client.response.write(message);
    }
  }
}

function isValidPassword(password) {
  return /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,10}$/.test(password);
}

function isValidDateString(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function normalizeRoles(roles) {
  if (Array.isArray(roles)) return roles;

  if (typeof roles === "string") {
    try {
      const parsedRoles = JSON.parse(roles);
      return Array.isArray(parsedRoles) ? parsedRoles : [];
    } catch {
      return [];
    }
  }

  return [];
}

/** Return whether a user belongs to the requested role/group. */
async function checkGroup(userId, groupName) {
  if (typeof userId !== "string" || !UUID_PATTERN.test(userId) || !allowedRoles.includes(groupName)) {
    return false;
  }

  const [users] = await db.execute(
    `SELECT JSON_CONTAINS(role, JSON_QUOTE(?)) AS isMember
     FROM Users
     WHERE id = ?
     LIMIT 1`,
    [groupName, userId],
  );

  return users.length > 0 && Boolean(users[0].isMember);
}

async function requireAdmin(req, res, next) {
  //check if admin, run after requireAuth
  try {
    const isAdmin = await checkGroup(req.user.id, "Admin");

    if (!isAdmin) {
      return res.status(403).json({ message: "Admin access required" });
    }

    return next();
  } catch (error) {
    console.error("Group membership check error:", error);
    return res.status(500).json({ message: "Unable to verify account privileges" });
  }
}

function requireApplicationAccess(req, res, next) {
  const applicationRoles = ["Project Lead", "Project Manager", "Developer"];

  if (!applicationRoles.some((role) => req.user.roles.includes(role))) {
    return res.status(403).json({ message: "Application access required" });
  }

  return next();
}

function validateUserInput(body, isEdit = false) {
  const username = String(body.username || "").trim();
  const email = String(body.email || "")
    .trim()
    .toLowerCase();
  const password = String(body.password || "");
  const roles = Array.isArray(body.roles) ? [...new Set(body.roles)] : [];
  const isActive = body.isActive;

  if (!username || username.length > 50) return { error: "Username is required and must be 50 characters or fewer" };
  const emailPattern = /^[^\s@]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
  if (!emailPattern.test(email) || email.length > 100) return { error: "Enter a valid email address, such as user@example.com" };
  if (!isEdit && !password) return { error: "Password is required" };
  if (password && !isValidPassword(password)) {
    return { error: "Password must be 8–10 characters and contain at least one letter, number, and special character" };
  }
  if (roles.length === 0 || roles.some((role) => !allowedRoles.includes(role))) return { error: "Select at least one valid role" };
  if (typeof isActive !== "boolean") return { error: "A valid account status is required" };

  return { value: { username, email, password, roles, isActive } };
}

function serializeUser(user) {
  //convert mysql to frontend format
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    roles: normalizeRoles(user.role),
    isActive: Boolean(user.isActive),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

async function findUserById(id) {
  //find users
  const [users] = await db.execute(
    `SELECT id, username, email, role, is_active AS isActive,
            created_at AS createdAt, updated_at AS updatedAt
     FROM Users WHERE id = ? LIMIT 1`,
    [id],
  );
  return users[0] ? serializeUser(users[0]) : null;
}

// Initialize the app and add middleware
app.use(express.json()); // Parse JSON requests sent by the React frontend
app.use(cookieParser());
app.use(express.static(frontendDirectory));

/** Authenticate users from the React frontend. */
app.post("/api/login", async (req, res) => {
  const email = String(req.body.email || "")
    .trim()
    .toLowerCase();
  const password = String(req.body.password || "");

  if (!email || !password) {
    return res.status(400).json({
      message: "Email and password are required",
    });
  }

  try {
    const [users] = await db.execute(
      `SELECT id, username, password, email, role
       FROM Users
       WHERE email = ? AND is_active = TRUE
       LIMIT 1`,
      [email],
    );

    if (users.length === 0 || !(await argon2.verify(users[0].password, password))) {
      return res.status(401).json({
        message: "Email or password is incorrect",
      });
    }

    const userRecord = users[0];
    const user = {
      id: userRecord.id,
      username: userRecord.username,
      email: userRecord.email,
      roles: normalizeRoles(userRecord.role),
    };

    const token = await createAuthToken(user.id);
    setAuthCookie(res, token);

    return res.json({
      message: "Login successful",
      user,
    });
  } catch (error) {
    console.error("Login database error:", error);

    return res.status(500).json({
      message: "Unable to log in at this time",
    });
  }
});

/** Return all user accounts to authenticated administrators. */
app.get("/api/users", requireAuth, requireAdmin, async (req, res) => {
  try {
    const [users] = await db.execute(
      `SELECT id, username, email, role,
              is_active AS isActive,
              created_at AS createdAt,
              updated_at AS updatedAt
       FROM Users
       ORDER BY username`,
    );

    return res.json({
      users: users.map(serializeUser),
    });
  } catch (error) {
    console.error("User list database error:", error);
    return res.status(500).json({ message: "Unable to load users at this time" });
  }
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
      `SELECT App_Acronym FROM Application
       WHERE App_Acronym = ?
       LIMIT 1
       FOR UPDATE`,
      [applicationAcronym],
    );
    if (!applications.length) {
      await connection.rollback();
      return res.status(404).json({ message: "Application not found" });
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
      `SELECT Plan_ID AS id, Plan_MVP_name AS name, Plan_app_Acronym AS applicationAcronym
       FROM Plan
       WHERE Plan_ID = ?
       LIMIT 1
       FOR UPDATE`,
      [planId],
    );
    if (!plans.length) {
      await connection.rollback();
      return res.status(404).json({ message: "Plan not found" });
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
    await connection.execute(
      `INSERT INTO Task
         (Task_id, Task_name, Task_description, Task_notes, Task_plan,
          Task_app_Acronym, Task_state, Task_creator, Task_owner, Task_createDate)
       VALUES (?, ?, ?, '', ?, ?, 'open', ?, NULL, CURRENT_TIMESTAMP)`,
      [taskId, name, description, planName, applicationAcronym, req.user.id],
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
  if (!taskId || taskId.length > 101) return res.status(400).json({ message: "Invalid task ID" });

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
      `SELECT t.Task_id AS id, t.Task_state AS state,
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
    if (tasks[0].requiredRole !== requiredRole || !(await checkGroup(req.user.id, tasks[0].requiredRole))) {
      await connection.rollback();
      return res.status(403).json({ message: `${tasks[0].requiredRole} access required to release this task` });
    }
    if (tasks[0].state !== "open") {
      await connection.rollback();
      return res.status(409).json({ message: "Only tasks in Open can be released" });
    }

    await connection.execute(
      `UPDATE Task SET Task_state = 'todo' WHERE Task_id = ? AND Task_state = 'open'`,
      [taskId],
    );
    await connection.commit();
    return res.json({ task: { id: taskId, state: "todo" } });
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
      `SELECT t.Task_id AS id, t.Task_state AS state,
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
    if (tasks[0].requiredRole !== requiredRole || !(await checkGroup(req.user.id, tasks[0].requiredRole))) {
      await connection.rollback();
      return res.status(403).json({ message: `${tasks[0].requiredRole} access required for this task action` });
    }
    if (tasks[0].state !== transition.from) {
      await connection.rollback();
      return res.status(409).json({ message: `This task is no longer in ${transition.from}` });
    }

    const ownerSql = transition.owner === "self"
      ? ", Task_owner = ?"
      : transition.owner === "none" ? ", Task_owner = NULL" : "";
    const updateParameters = transition.owner === "self"
      ? [transition.to, req.user.id, taskId, transition.from]
      : [transition.to, taskId, transition.from];
    await connection.execute(
      `UPDATE Task SET Task_state = ?${ownerSql}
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
    return res.json({ task: updatedTasks[0] });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error("Task workflow database error:", error);
    return res.status(500).json({ message: "Unable to update the task workflow" });
  } finally {
    if (connection) connection.release();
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

/** Create a user account. */
app.post("/api/users", requireAuth, requireAdmin, async (req, res) => {
  const validation = validateUserInput(req.body);
  if (validation.error) return res.status(400).json({ message: validation.error });
  const { username, email, password, roles, isActive } = validation.value;

  let connection;
  try {
    const passwordHash = await argon2.hash(password, argon2Options);
    const userId = randomUUID();
    connection = await db.getConnection();
    await connection.beginTransaction();

    const [duplicates] = await connection.execute("SELECT id FROM Users WHERE email = ? LIMIT 1 FOR UPDATE", [email]);
    if (duplicates.length) {
      await connection.rollback();
      return res.status(409).json({ message: "Email is already in use" });
    }

    await connection.execute(
      `INSERT INTO Users (id, username, password, email, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [userId, username, passwordHash, email, JSON.stringify(roles), isActive],
    );
    const [createdUsers] = await connection.execute(
      `SELECT id, username, email, role, is_active AS isActive,
              created_at AS createdAt, updated_at AS updatedAt
       FROM Users WHERE id = ? LIMIT 1`,
      [userId],
    );
    await connection.commit();
    const createdUser = serializeUser(createdUsers[0]);
    notifyUserUpdated(createdUser, req.user.id);
    return res.status(201).json({ user: createdUser });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "Email is already in use" });
    }
    console.error("Create user database error:", error);
    return res.status(500).json({ message: "Unable to create the user" });
  } finally {
    if (connection) connection.release();
  }
});

/** Update a user account. A blank password keeps the current password. */
app.patch("/api/users/:id", requireAuth, requireAdmin, async (req, res) => {
  const userId = req.params.id;
  if (!UUID_PATTERN.test(userId)) return res.status(400).json({ message: "Invalid user ID" });

  const originalUser = req.body.originalUser;
  if (!originalUser || typeof originalUser !== "object" || !originalUser.updatedAt) {
    return res.status(400).json({ message: "Original user data is required" });
  }

  const validation = validateUserInput(req.body, true);
  if (validation.error) return res.status(400).json({ message: validation.error });
  const { username, email, password, roles, isActive } = validation.value;

  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();

    const [lockedUsers] = await connection.execute(
      `SELECT id, username, email, role, is_active AS isActive,
              created_at AS createdAt, updated_at AS updatedAt
       FROM Users
       WHERE id IN (?, ?)
       ORDER BY id
       FOR UPDATE`,
      [req.user.id, userId],
    );
    const requestingAdmin = lockedUsers.find((user) => user.id === req.user.id);
    const existingUserRecord = lockedUsers.find((user) => user.id === userId);

    if (!requestingAdmin || !Boolean(requestingAdmin.isActive) || !normalizeRoles(requestingAdmin.role).includes("Admin")) {
      await connection.rollback();
      return res.status(403).json({ message: "Admin access required" });
    }
    if (!existingUserRecord) {
      await connection.rollback();
      return res.status(404).json({ message: "User not found" });
    }

    const originalRoles = normalizeRoles(originalUser.roles).sort();
    const currentRoles = normalizeRoles(existingUserRecord.role).sort();
    const userWasChanged =
      existingUserRecord.username !== originalUser.username ||
      existingUserRecord.email !== originalUser.email ||
      Boolean(existingUserRecord.isActive) !== Boolean(originalUser.isActive) ||
      JSON.stringify(currentRoles) !== JSON.stringify(originalRoles) ||
      new Date(existingUserRecord.updatedAt).getTime() !== new Date(originalUser.updatedAt).getTime();

    if (userWasChanged) {
      await connection.rollback();
      return res.status(409).json({ message: "User has been updated by another admin, refresh to try again" });
    }

    const [duplicates] = await connection.execute("SELECT id FROM Users WHERE email = ? AND id <> ? LIMIT 1 FOR UPDATE", [email, userId]);
    if (duplicates.length) {
      await connection.rollback();
      return res.status(409).json({ message: "Email is already in use" });
    }

    if (password) {
      const passwordHash = await argon2.hash(password, argon2Options);
      await connection.execute("UPDATE Users SET username = ?, email = ?, password = ?, role = ?, is_active = ? WHERE id = ?", [username, email, passwordHash, JSON.stringify(roles), isActive, userId]);
    } else {
      await connection.execute("UPDATE Users SET username = ?, email = ?, role = ?, is_active = ? WHERE id = ?", [username, email, JSON.stringify(roles), isActive, userId]);
    }

    const [updatedUsers] = await connection.execute(
      `SELECT id, username, email, role, is_active AS isActive,
              created_at AS createdAt, updated_at AS updatedAt
       FROM Users WHERE id = ? LIMIT 1`,
      [userId],
    );
    const updatedUser = serializeUser(updatedUsers[0]);
    await connection.commit();
    notifyAuthChanged(updatedUser);
    notifyUserUpdated(updatedUser, req.user.id);

    if (userId === req.user.id && !isActive) {
      clearAuthCookie(res);
      return res.json({ user: updatedUser, loggedOut: true });
    }

    return res.json({ user: updatedUser, loggedOut: false });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "Email is already in use" });
    }
    console.error("Update user database error:", error);
    return res.status(500).json({ message: "Unable to update the user" });
  } finally {
    if (connection) connection.release();
  }
});

/** Return the user represented by the current JWT. */
app.get("/api/auth", requireAuth, (req, res) => {
  return res.json({
    authenticated: true,
    user: req.user,
  });
});

/** Push account status and role changes to every browser logged in as this user. */
app.get("/api/auth/events", requireAuth, (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write("event: connected\ndata: {}\n\n");

  const userId = req.user.id;
  const clients = authEventClients.get(userId) || new Set();
  const client = { response: res, roles: req.user.roles };
  clients.add(client);
  authEventClients.set(userId, clients);

  const heartbeat = setInterval(() => res.write(": keep-alive\n\n"), 25_000);
  const expiresIn = Math.max(0, req.authExpiresAt - Date.now());
  const expiryTimer = setTimeout(() => {
    res.write(`event: auth-changed\ndata: ${JSON.stringify({ loggedOut: true, user: null })}\n\n`);
    res.end();
  }, expiresIn);

  req.on("close", () => {
    clearInterval(heartbeat);
    clearTimeout(expiryTimer);
    clients.delete(client);
    if (clients.size === 0) authEventClients.delete(userId);
  });
});

/** Change the password for the currently authenticated user. */
app.patch("/api/change-password", requireAuth, async (req, res) => {
  const currentPassword = String(req.body.currentPassword || "");
  const newPassword = String(req.body.newPassword || "");
  const confirmPassword = String(req.body.confirmPassword || "");

  if (!currentPassword || !newPassword || !confirmPassword) {
    return res.status(400).json({ message: "All password fields are required" });
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ message: "New passwords do not match" });
  }
  if (!isValidPassword(newPassword)) {
    return res.status(400).json({ message: "Password must be 8–10 characters and contain at least one letter, number, and special character" });
  }

  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();

    const [users] = await connection.execute("SELECT password, is_active AS isActive FROM Users WHERE id = ? LIMIT 1 FOR UPDATE", [req.user.id]);
    if (!users.length || !Boolean(users[0].isActive)) {
      await connection.rollback();
      clearAuthCookie(res);
      return res.status(401).json({ message: "Account is unavailable" });
    }
    if (!(await argon2.verify(users[0].password, currentPassword))) {
      await connection.rollback();
      return res.status(400).json({ message: "Current password is incorrect" });
    }

    const passwordHash = await argon2.hash(newPassword, argon2Options);
    await connection.execute("UPDATE Users SET password = ? WHERE id = ?", [passwordHash, req.user.id]);
    await connection.commit();
    return res.json({ message: "Password changed successfully" });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error("Change password error:", error);
    return res.status(500).json({ message: "Unable to change the password" });
  } finally {
    if (connection) connection.release();
  }
});

/** Log out a user of the React frontend. */
app.post("/api/logout", (req, res) => {
  clearAuthCookie(res);
  return res.status(204).end();
});

/** Handle logout function */
app.get("/logout", (req, res) => {
  clearAuthCookie(res);
  res.redirect("/login");
});

/** Display the built React application for each client-side route. */
app.get(["/", "/login", "/applications", "/applications/:acronym/plans-tasks", "/applications/:acronym/task-board", "/user-management"], (req, res) => {
  res.sendFile(path.join(frontendDirectory, "index.html"), (error) => {
    if (error && !res.headersSent) {
      res.status(503).send("React frontend has not been built. Run the frontend build command first.");
    }
  });
});

/** App listening on port */
app.listen(port, () => {
  console.log(`TMS API listening at http://localhost:${port}`);
});
