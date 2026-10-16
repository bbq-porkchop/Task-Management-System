require("dotenv").config();

const cookieParser = require("cookie-parser");
const path = require("path");
const express = require("express");
const { registerUmsRoutes } = require("./ums");
const { notifyTaskChanged, registerTmsRoutes } = require("./tms");
const { registerApiRoutes } = require("./apis");

const app = express();
const port = Number(process.env.PORT || 3000);
const frontendDirectory = path.join(__dirname, "..", "frontend", "dist");

app.use(express.json());
app.use(cookieParser());
app.use(express.static(frontendDirectory));

registerUmsRoutes(app);
registerTmsRoutes(app);
registerApiRoutes(app, { notifyTaskChanged });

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
