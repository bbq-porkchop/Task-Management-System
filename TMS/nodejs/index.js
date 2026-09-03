require("dotenv").config();

const argon2 = require("argon2");
const db = require("./database");
const path = require("path");
const express = require("express");
const session = require("express-session");
const app = express();
const port = Number(process.env.PORT || 3000);
const frontendDirectory = path.join(__dirname, "..", "frontend", "dist");
const allowedRoles = ["Admin", "Project Lead", "Project Manager", "Developer"];
const argon2Options = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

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
  if (!Number.isInteger(Number(userId)) || !allowedRoles.includes(groupName)) {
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

async function isUserActive(userId) {
  const [users] = await db.execute(
    "SELECT is_active AS isActive FROM Users WHERE id = ? LIMIT 1",
    [userId],
  );
  return users.length > 0 && Boolean(users[0].isActive);
}

async function requireAdmin(req, res, next) {
  if (req.session.isLoggedIn !== true) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const [isAdmin, active] = await Promise.all([
      checkGroup(req.session.userId, "Admin"),
      isUserActive(req.session.userId),
    ]);

    if (!active) {
      req.session.destroy(() => {});
      res.clearCookie("connect.sid");
      return res.status(401).json({ message: "Account is disabled" });
    }

    if (!isAdmin) {
      return res.status(403).json({ message: "Admin access required" });
    }

    return next();
  } catch (error) {
    console.error("Group membership check error:", error);
    return res.status(500).json({ message: "Unable to verify account privileges" });
  }
}

function validateUserInput(body, isEdit = false) {
  const username = String(body.username || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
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
app.use(express.static(frontendDirectory));

app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
  }),
);

/** Authenticate users from the React frontend. */
app.post("/api/login", async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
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

    req.session.isLoggedIn = true;
    req.session.userId = user.id;
    req.session.username = user.username;
    req.session.roles = user.roles;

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
app.get("/api/users", requireAdmin, async (req, res) => {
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

/** Create a user account. */
app.post("/api/users", requireAdmin, async (req, res) => {
  const validation = validateUserInput(req.body);
  if (validation.error) return res.status(400).json({ message: validation.error });
  const { username, email, password, roles, isActive } = validation.value;

  try {
    const [duplicates] = await db.execute(
      "SELECT id FROM Users WHERE email = ? LIMIT 1",
      [email],
    );
    if (duplicates.length) return res.status(409).json({ message: "Email is already in use" });

    const passwordHash = await argon2.hash(password, argon2Options);
    const [result] = await db.execute(
      `INSERT INTO Users (username, password, email, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [username, passwordHash, email, JSON.stringify(roles), isActive],
    );
    return res.status(201).json({ user: await findUserById(result.insertId) });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "Email is already in use" });
    }
    console.error("Create user database error:", error);
    return res.status(500).json({ message: "Unable to create the user" });
  }
});

/** Update a user account. A blank password keeps the current password. */
app.patch("/api/users/:id", requireAdmin, async (req, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId < 1) return res.status(400).json({ message: "Invalid user ID" });

  const validation = validateUserInput(req.body, true);
  if (validation.error) return res.status(400).json({ message: validation.error });
  const { username, email, password, roles, isActive } = validation.value;

  try {
    const existingUser = await findUserById(userId);
    if (!existingUser) return res.status(404).json({ message: "User not found" });
    if (username !== existingUser.username) {
      return res.status(400).json({ message: "Username cannot be changed" });
    }
    const [duplicates] = await db.execute(
      "SELECT id FROM Users WHERE email = ? AND id <> ? LIMIT 1",
      [email, userId],
    );
    if (duplicates.length) return res.status(409).json({ message: "Email is already in use" });

    if (password) {
      const passwordHash = await argon2.hash(password, argon2Options);
      await db.execute(
        "UPDATE Users SET username = ?, email = ?, password = ?, role = ?, is_active = ? WHERE id = ?",
        [username, email, passwordHash, JSON.stringify(roles), isActive, userId],
      );
    } else {
      await db.execute(
        "UPDATE Users SET username = ?, email = ?, role = ?, is_active = ? WHERE id = ?",
        [username, email, JSON.stringify(roles), isActive, userId],
      );
    }

    const updatedUser = await findUserById(userId);

    if (userId === req.session.userId && !isActive) {
      return req.session.destroy((sessionError) => {
        if (sessionError) {
          console.error("Self-deactivation session error:", sessionError);
          return res.status(500).json({ message: "User was disabled, but the session could not be closed" });
        }

        res.clearCookie("connect.sid");
        return res.json({ user: updatedUser, loggedOut: true });
      });
    }

    if (userId === req.session.userId) {
      req.session.username = username;
      req.session.roles = roles;
    }
    return res.json({ user: updatedUser, loggedOut: false });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "Email is already in use" });
    }
    console.error("Update user database error:", error);
    return res.status(500).json({ message: "Unable to update the user" });
  }
});

/** Return the current React user's session. */
app.get("/api/session", (req, res) => {
  if (req.session.isLoggedIn !== true) {
    return res.status(401).json({ authenticated: false });
  }

  return res.json({
    authenticated: true,
    user: {
      id: req.session.userId,
      username: req.session.username,
      roles: req.session.roles,
    },
  });
});

/** Change the password for the currently authenticated user. */
app.patch("/api/change-password", async (req, res) => {
  if (req.session.isLoggedIn !== true) {
    return res.status(401).json({ message: "Authentication required" });
  }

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

  try {
    const [users] = await db.execute(
      "SELECT password, is_active AS isActive FROM Users WHERE id = ? LIMIT 1",
      [req.session.userId],
    );
    if (!users.length || !Boolean(users[0].isActive)) {
      req.session.destroy(() => {});
      res.clearCookie("connect.sid");
      return res.status(401).json({ message: "Account is unavailable" });
    }
    if (!(await argon2.verify(users[0].password, currentPassword))) {
      return res.status(400).json({ message: "Current password is incorrect" });
    }

    const passwordHash = await argon2.hash(newPassword, argon2Options);
    await db.execute("UPDATE Users SET password = ? WHERE id = ?", [passwordHash, req.session.userId]);
    return res.json({ message: "Password changed successfully" });
  } catch (error) {
    console.error("Change password error:", error);
    return res.status(500).json({ message: "Unable to change the password" });
  }
});

/** Log out a user of the React frontend. */
app.post("/api/logout", (req, res, next) => {
  req.session.destroy((error) => {
    if (error) {
      return next(error);
    }

    res.clearCookie("connect.sid");
    return res.status(204).end();
  });
});

/** Handle logout function */
app.get("/logout", (req, res) => {
  req.session.isLoggedIn = false;
  res.redirect("/");
});

/** Display the built React application for each client-side route. */
app.get(["/", "/login", "/applications", "/user-management"], (req, res) => {
  res.sendFile(path.join(frontendDirectory, "index.html"), (error) => {
    if (error && !res.headersSent) {
      res.status(503).send(
        "React frontend has not been built. Run the frontend build command first.",
      );
    }
  });
});

/** App listening on port */
app.listen(port, () => {
  console.log(`TMS API listening at http://localhost:${port}`);
});
