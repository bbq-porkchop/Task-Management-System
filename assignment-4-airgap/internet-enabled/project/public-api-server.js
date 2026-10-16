require("dotenv").config();

const express = require("express");
const { registerApiRoutes } = require("./apis");

const app = express();
const port = Number(process.env.PORT || 3000);

app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));

// Assignment 4 container entry point: register only the three Assignment 3 APIs.
registerApiRoutes(app);

app.use((req, res) => {
  res.status(404).json({ code: 404, message: "Endpoint not found" });
});

app.listen(port, "0.0.0.0", () => {
  console.log(`TMS public APIs listening on port ${port}`);
});
