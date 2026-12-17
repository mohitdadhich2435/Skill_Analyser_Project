import test from "node:test";
import assert from "node:assert/strict";
import { computeMatch, computeSkillGap } from "../utils/scoring.js";

const baseJob = {
  industry: "solar",
  minEducation: "iti",
  minExperienceYears: 1,
  location: { city: "Jaipur", state: "Rajasthan" },
  requiredSkills: [
    { skillId: "solar", requiredLevel: 2, weight: 5, mandatory: true },
  ],
};

test("all skills met", () => {
  const user = { skills: [{ skillId: "solar", level: 3, source: "assessed" }], education: { level: "iti" }, experienceYears: 2, careerInterests: ["solar"], preferredLocation: { city: "Jaipur", state: "Rajasthan" } };
  assert.equal(computeMatch(user, baseJob).eligible, true);
});

test("none met", () => {
  const user = { skills: [], education: { level: "none" }, experienceYears: 0, careerInterests: [], preferredLocation: {} };
  const result = computeMatch(user, baseJob);
  assert.equal(result.eligible, false);
  assert.equal(result.gaps[0].levelGap, 2);
});

test("assessed and self score differently", () => {
  const job = { ...baseJob, requiredSkills: [{ skillId: "solar", requiredLevel: 2, weight: 5, mandatory: false }] };
  const self = computeMatch({ skills: [{ skillId: "solar", level: 2, source: "self" }] }, job);
  const assessed = computeMatch({ skills: [{ skillId: "solar", level: 2, source: "assessed" }] }, job);
  assert.ok(assessed.factors.skills > self.factors.skills);
});

test("missing mandatory makes not eligible", () => {
  const result = computeMatch({ skills: [{ skillId: "solar", level: 1, source: "self" }] }, baseJob);
  assert.equal(result.eligible, false);
  assert.deepEqual(result.missingMandatory, ["solar"]);
});

test("job with no requirements remains eligible", () => {
  const job = { ...baseJob, requiredSkills: [], minEducation: "none", minExperienceYears: 0 };
  assert.equal(computeMatch({ skills: [], education: { level: "none" }, experienceYears: 0 }, job).eligible, true);
});

test("computeSkillGap reports gaps", () => {
  assert.equal(computeSkillGap([], [{ skillId: "x", requiredLevel: 3, weight: 1 }])[0].levelGap, 3);
});
