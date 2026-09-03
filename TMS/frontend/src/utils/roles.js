export const APPLICATION_ROLES = [
  "Project Lead",
  "Project Manager",
  "Developer",
];

export const USER_ROLES = ["Admin", ...APPLICATION_ROLES];

const ROLE_COLOUR_CLASSES = {
  Admin: { avatar: "bg-brand", username: "text-brand" },
  "Project Lead": { avatar: "bg-red-500", username: "text-red-700" },
  "Project Manager": { avatar: "bg-amber-500", username: "text-amber-700" },
  Developer: { avatar: "bg-emerald-500", username: "text-emerald-700" },
};

const DEFAULT_COLOUR_CLASSES = {
  avatar: "bg-slate-500",
  username: "text-slate-900",
};

export function getHighestRole(roles) {
  return sortRoles(roles)[0] || null;
}

export function sortRoles(roles) {
  const normalizedRoles = normalizeRoles(roles);
  return USER_ROLES.filter((role) => normalizedRoles.includes(role));
}

export function getRoleColourClasses(roles) {
  return ROLE_COLOUR_CLASSES[getHighestRole(roles)] || DEFAULT_COLOUR_CLASSES;
}

export function normalizeRoles(roles) {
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

export function hasRole(user, role) {
  return normalizeRoles(user?.roles).includes(role);
}

export function hasApplicationAccess(user) {
  const roles = normalizeRoles(user?.roles);
  return APPLICATION_ROLES.some((role) => roles.includes(role));
}

export function getLandingPath(user) {
  if (hasApplicationAccess(user)) return "/applications";
  if (hasRole(user, "Admin")) return "/user-management";
  return "/login";
}
