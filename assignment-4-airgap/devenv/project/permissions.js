const db = require("./database");

const allowedRoles = ["Admin", "Project Lead", "Project Manager", "Developer"];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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


module.exports = { allowedRoles, UUID_PATTERN, checkGroup, requireAdmin, requireApplicationAccess };

