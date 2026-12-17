import { requireAuth } from "../lib/session.js";

export function requireRole(...roles) {
  return [
    requireAuth,
    (req, res, next) => roles.includes(req.user.role)
      ? next()
      : res.status(403).json({ error: { code: "FORBIDDEN", message: "You do not have permission" } }),
  ];
}
