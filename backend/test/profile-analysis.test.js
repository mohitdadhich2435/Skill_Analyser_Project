import test from "node:test";
import assert from "node:assert/strict";
import { analyzeProfileSkills } from "../services/profileExtractor.js";

test("profile skill analysis uses only skills relevant to selected interests", () => {
  const skills = [
    { skillId: "wiring", category: "electrical", name: { en: "Wiring" } },
    { skillId: "solar", category: "solar", name: { en: "Solar installation" } },
  ];
  const analysis = analyzeProfileSkills({
    careerInterests: ["electrical"],
    preferredLanguage: "en",
    skills: [{ skillId: "wiring", level: 2, evidence: "I have practiced wiring" }],
  }, skills);

  assert.equal(analysis.strengths.length, 1);
  assert.equal(analysis.strengths[0].status, "strength");
  assert.deepEqual(analysis.gaps, []);
  assert.deepEqual(analysis.roadmap, []);
});

test("unmentioned interest-area skills are flagged for confirmation, not assumed absent", () => {
  const analysis = analyzeProfileSkills({
    careerInterests: ["solar"],
    preferredLanguage: "en",
    skills: [],
  }, [{ skillId: "solar", category: "solar", name: { en: "Solar installation" } }]);

  assert.equal(analysis.gaps[0].status, "not_mentioned");
  assert.match(analysis.gaps[0].message, /confirm/);
  assert.equal(analysis.roadmap[0].skillId, "solar");
});
