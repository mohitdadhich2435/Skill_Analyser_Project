import Membership from "../models/membership.js";
import Organization from "../models/organization.js";
import mongoose from "mongoose";

export async function requireOrganizationMembership(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.organizationId)) {
      return res.status(404).json({ error: "Organization not found" });
    }

    const organization = await Organization.findOne({
      _id: req.params.organizationId,
      status: "active",
    });
    if (!organization) return res.status(404).json({ error: "Organization not found" });

    const membership = await Membership.findOne({
      userId: req.user._id,
      organizationId: organization._id,
      status: "active",
    });
    if (!membership) return res.status(404).json({ error: "Organization not found" });

    req.organization = organization;
    req.membership = membership;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireOrganizationRole(...roles) {
  return (req, res, next) => {
    if (!req.membership || !roles.includes(req.membership.role)) {
      return res.status(403).json({ error: "Insufficient organization permissions" });
    }
    next();
  };
}
