export function computeSkillGap(userSkills = [], requiredSkills = []) {
  const byId = new Map(userSkills.map((item) => [item.skillId, item]));
  return requiredSkills.map((required) => {
    const user = byId.get(required.skillId);
    const userLevel = user?.level ?? 0;
    const source = user?.source ?? null;
    const gap = Math.max(0, required.requiredLevel - userLevel);
    return {
      skillId: required.skillId,
      requiredLevel: required.requiredLevel,
      userLevel,
      levelGap: gap,
      weight: required.weight,
      mandatory: Boolean(required.mandatory),
      source,
      met: gap === 0,
    };
  });
}

const educationRank = { none: 0, class10: 1, class12: 2, iti: 3, diploma: 4, graduate: 5 };

export function computeMatch(user, job) {
  const gaps = computeSkillGap(user?.skills ?? [], job.requiredSkills ?? []);
  let weightedMet = 0;
  let totalWeight = 0;
  for (const gap of gaps) {
    const weight = gap.weight || 1;
    totalWeight += weight;
    if (gap.met) weightedMet += weight * (gap.source === "assessed" ? 1 : 0.7);
  }
  const skillsScore = totalWeight ? (weightedMet / totalWeight) * 100 : 100;

  const userEducation = educationRank[user?.education?.level ?? "none"] ?? 0;
  const jobEducation = educationRank[job?.minEducation ?? "none"] ?? 0;
  const educationMet = userEducation >= jobEducation;
  const educationScore = educationMet ? 100 : 0;

  const userCity = (user?.preferredLocation?.city || "").trim().toLowerCase();
  const userState = (user?.preferredLocation?.state || "").trim().toLowerCase();
  const jobCity = (job?.location?.city || "").trim().toLowerCase();
  const jobState = (job?.location?.state || "").trim().toLowerCase();
  let locationScore = 0;
  if (jobState && userState === jobState) locationScore = jobCity && userCity === jobCity ? 100 : 60;
  if (jobCity && userCity === jobCity) locationScore = 100;

  const interests = new Set((user?.careerInterests || []).map((value) => String(value).toLowerCase()));
  const interestScore = interests.has(String(job.industry || "").toLowerCase()) ? 100 : 0;

  const experienceMet = (user?.experienceYears ?? 0) >= (job?.minExperienceYears ?? 0);
  const experienceScore = experienceMet ? 100 : 0;

  const matchScore = Math.round(
    skillsScore * 0.40 +
    educationScore * 0.25 +
    locationScore * 0.15 +
    interestScore * 0.10 +
    experienceScore * 0.10,
  );

  const missingMandatory = gaps.filter((gap) => gap.mandatory && gap.levelGap > 0).map((gap) => gap.skillId);
  const missingEducation = !educationMet;
  const missingExperience = !experienceMet;
  const eligible = gaps.filter((gap) => gap.mandatory).every((gap) => gap.met) && educationMet && experienceMet;

  return {
    matchScore,
    eligible,
    factors: {
      skills: Math.round(skillsScore),
      education: Math.round(educationScore),
      location: Math.round(locationScore),
      interest: Math.round(interestScore),
      experience: Math.round(experienceScore),
    },
    gaps,
    missingMandatory,
    missingEducation,
    missingExperience,
  };
}

export function rankJobs(user, jobs) {
  return jobs.map((job) => ({ job, ...computeMatch(user, job) }))
    .sort((left, right) => right.matchScore - left.matchScore);
}
