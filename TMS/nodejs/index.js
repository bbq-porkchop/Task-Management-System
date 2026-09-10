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

  for (const response of clients) {
    //send to all connections of user
    response.write(message);
    if (!user.isActive) response.end();
  }

  if (!user.isActive) authEventClients.delete(user.id);
}

function isValidPassword(password) {
  return /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,10}$/.test(password);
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
              App_Acronym AS acronym,
              App_Name AS name,
              App_Description AS description,
              App_Rnumber AS runningNumber,
              DATE_FORMAT(App_startDate, '%Y-%m-%d') AS startDate,
              DATE_FORMAT(App_endDate, '%Y-%m-%d') AS endDate,
              App_permit_Open AS permitOpen,
              App_permit_toDoList AS permitToDo,
              App_permit_Doing AS permitDoing,
              App_permit_Done AS permitDone
       FROM Application
       ORDER BY App_Acronym`,
    );

    return res.json({ applications });
  } catch (error) {
    console.error("Application list database error:", error);
    return res.status(500).json({ message: "Unable to load applications at this time" });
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
    return res.status(201).json({ user: serializeUser(createdUsers[0]) });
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
  clients.add(res);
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
    clients.delete(res);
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
app.get(["/", "/login", "/applications", "/user-management"], (req, res) => {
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
