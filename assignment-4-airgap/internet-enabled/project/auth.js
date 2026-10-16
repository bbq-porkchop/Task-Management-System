const db = require("./database");

const AUTH_COOKIE_NAME = "tms_auth"; //cookie info
const JWT_ISSUER = "tms-api";
const JWT_AUDIENCE = "tms-web";
const JWT_LIFETIME = "2h";

const jwtSecretValue = process.env.JWT_SECRET;

if (!jwtSecretValue) {
  throw new Error("JWT_SECRET is required in TMS/nodejs/.env");
}

const jwtSecret = new TextEncoder().encode(jwtSecretValue);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeRoles(roles) {
  if (Array.isArray(roles)) return roles;
  if (typeof roles !== "string") return [];

  try {
    const parsedRoles = JSON.parse(roles);
    return Array.isArray(parsedRoles) ? parsedRoles : [];
  } catch {
    return [];
  }
}

//create JWT when successfully log in
async function createAuthToken(userId) {
  const { SignJWT } = await import("jose");

  return new SignJWT({}).setProtectedHeader({ alg: "HS256", typ: "JWT" }).setSubject(String(userId)).setIssuer(JWT_ISSUER).setAudience(JWT_AUDIENCE).setIssuedAt().setExpirationTime(JWT_LIFETIME).sign(jwtSecret);
}

//verify signature, token not expired, iss and aud is as described, and algorithm is correct
async function verifyAuthToken(token) {
  const { jwtVerify } = await import("jose");
  const { payload } = await jwtVerify(token, jwtSecret, {
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    algorithms: ["HS256"],
  });
  return payload;
}

//create cookie
function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });
}

//logout or expired
function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });
}

async function requireAuth(req, res, next) {
  const token = req.cookies[AUTH_COOKIE_NAME];
  //no cookie
  if (!token) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const payload = await verifyAuthToken(token); //check token is correct
    const userId = payload.sub;

    if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
      //check if uuid format
      throw new Error("Invalid JWT subject");
    }

    const [users] = await db.execute(
      //get logged in account information
      `SELECT id, username, email, role, is_active AS isActive
       FROM Users
       WHERE id = ?
       LIMIT 1`,
      [userId],
    );

    //disabled account/account does not exist
    if (!users.length || !Boolean(users[0].isActive)) {
      clearAuthCookie(res);
      return res.status(401).json({ message: "Account is unavailable" });
    }

    //attach user info
    req.user = {
      id: users[0].id,
      username: users[0].username,
      email: users[0].email,
      roles: normalizeRoles(users[0].role),
    };
    req.authExpiresAt = Number(payload.exp) * 1000;
    return next();
  } catch {
    clearAuthCookie(res);
    return res.status(401).json({ message: "Invalid or expired authentication token" });
  }
}

// Authenticate external API requests with the same JWT issued at login.
async function requireBearerAuth(req, res, next) {
  const authorization = String(req.headers.authorization || "");
  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return res.status(401).json({
      code: 401,
      message: "A JWT access token is required",
    });
  }

  try {
    const payload = await verifyAuthToken(match[1].trim());
    const userId = payload.sub;

    if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
      throw new Error("Invalid JWT subject");
    }

    const [users] = await db.execute(
      `SELECT id, username, email, role, is_active AS isActive
       FROM Users
       WHERE id = ?
       LIMIT 1`,
      [userId],
    );

    if (!users.length || !Boolean(users[0].isActive)) {
      return res.status(401).json({
        code: 401,
        message: "Account is unavailable",
      });
    }

    req.user = {
      id: users[0].id,
      username: users[0].username,
      email: users[0].email,
      roles: normalizeRoles(users[0].role),
    };
    req.authExpiresAt = Number(payload.exp) * 1000;
    return next();
  } catch {
    return res.status(401).json({
      code: 401,
      message: "Invalid or expired JWT access token",
    });
  }
}

module.exports = {
  clearAuthCookie,
  createAuthToken,
  requireBearerAuth,
  requireAuth,
  setAuthCookie,
};
