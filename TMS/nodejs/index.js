require("dotenv").config();

const db = require("./database");
const express = require("express");
const session = require("express-session");
const bodyParser = require("body-parser");
const app = express();
const port = 3000;

// Inititalize the app and add middleware
app.set("view engine", "pug"); // Setup the pug
app.use(bodyParser.urlencoded({ extended: true })); // Setup the body parser to handle form submits

app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
  }),
);

/** Handle login display and form submit */
app.get("/login", (req, res) => {
  if (req.session.isLoggedIn === true) {
    return res.redirect("/");
  }
  res.render("login", { error: false });
});

app.post("/login", async (req, res) => {
  const { username, password } = req.body;

  try {
    const [accounts] = await db.execute(
      `SELECT id, username, email
       FROM accounts
       WHERE username = ? AND password = ?
       LIMIT 1`,
      [username, password],
    );

    if (accounts.length === 0) {
      return res.status(401).render("login", {
        error: "Username or password is incorrect",
      });
    }

    const account = accounts[0];

    req.session.isLoggedIn = true;
    req.session.userId = account.id;
    req.session.username = account.username;

    return res.redirect("/");
  } catch (error) {
    console.error("Login database error:", error);

    return res.status(500).render("login", {
      error: "Unable to log in at this time",
    });
  }
});

/** Handle logout function */
app.get("/logout", (req, res) => {
  req.session.isLoggedIn = false;
  res.redirect("/");
});

/** Simulated bank functionality */
app.get("/", (req, res) => {
  res.render("index", { isLoggedIn: req.session.isLoggedIn });
});

app.get("/balance", (req, res) => {
  if (req.session.isLoggedIn === true) {
    res.send("Your account balance is $1234.52");
  } else {
    res.redirect("/login?redirect_url=/balance");
  }
});

app.get("/account", (req, res) => {
  if (req.session.isLoggedIn === true) {
    res.send("Your account number is ACL9D42294");
  } else {
    res.redirect("/login?redirect_url=/account");
  }
});

app.get("/contact", (req, res) => {
  res.send("Our address : 321 Main Street, Beverly Hills.");
});

/** App listening on port */
app.listen(port, () => {
  console.log(`MyBank app listening at http://localhost:${port}`);
});
