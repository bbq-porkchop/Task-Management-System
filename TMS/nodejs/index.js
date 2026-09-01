require("dotenv").config();

const db = require("./database");
const path = require("path");
const express = require("express");
const session = require("express-session");
const app = express();
const port = Number(process.env.PORT || 3000);
const frontendDirectory = path.join(__dirname, "..", "frontend", "dist");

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
  const username = String(req.body.username || "").trim();
  const password = String(req.body.password || "");

  if (!username || !password) {
    return res.status(400).json({
      message: "Username and password are required",
    });
  }

  try {
    const [accounts] = await db.execute(
      `SELECT id, username, email
       FROM accounts
       WHERE username = ? AND password = ?
       LIMIT 1`,
      [username, password],
    );

    if (accounts.length === 0) {
      return res.status(401).json({
        message: "Username or password is incorrect",
      });
    }

    const account = accounts[0];

    req.session.isLoggedIn = true;
    req.session.userId = account.id;
    req.session.username = account.username;

    return res.json({
      message: "Login successful",
      user: account,
    });
  } catch (error) {
    console.error("Login database error:", error);

    return res.status(500).json({
      message: "Unable to log in at this time",
    });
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
    },
  });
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
app.get(["/", "/login", "/applications"], (req, res) => {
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
