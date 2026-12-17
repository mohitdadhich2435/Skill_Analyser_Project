function matchesSkill(requiredSkillName, candidateSkills) {
  const reqWords = requiredSkillName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);

  return candidateSkills.some((cand) => {
    const lowerCand = String(cand).toLowerCase();
    if (lowerCand === requiredSkillName.toLowerCase()) return true;
    const overlap = reqWords.filter((w) => lowerCand.includes(w));
    return overlap.length >= 2 || (reqWords.length === 1 && overlap.length === 1);
  });
}

function getKnowledgeOffset(knowledgeLevel) {
  if (knowledgeLevel === 'advanced') return 12;
  if (knowledgeLevel === 'beginner') return -10;
  return 0; // intermediate
}

export function scoreCandidateDeterministically(extracted, catalog, userProfile = null) {
  const roleEntry = catalog[extracted.tradeKey] || catalog.electrician;
  const knowledgeLevel = userProfile?.knowledgeLevel || extracted.knowledgeLevel || 'intermediate';
  const knowledgeOffset = getKnowledgeOffset(knowledgeLevel);
  const expYears =
    typeof extracted.experienceYears === 'number'
      ? extracted.experienceYears
      : userProfile?.experienceYears ?? 2;

  const userKnownSkills = Array.isArray(userProfile?.knownSkills) ? userProfile.knownSkills : [];
  const candidateSkillPool = Array.from(
    new Set([
      ...(extracted.detectedSkills || []),
      ...userKnownSkills,
      ...(knowledgeLevel === 'beginner' ? (roleEntry.inherentSkills || []).slice(0, 2) : (roleEntry.inherentSkills || []))
    ])
  );

  let matchedWeight = 0;
  let totalWeight = 0;
  const verifiedSkills = [];
  const missingSkills = [];
  const radarData = [];

  const expRadarBoost = Math.min(15, Math.max(0, expYears * 3));

  for (const reqSkill of roleEntry.requiredSkills) {
    totalWeight += reqSkill.weight;
    const explicitMention = matchesSkill(reqSkill.name, [
      ...(extracted.detectedSkills || []),
      ...userKnownSkills
    ]);
    const hasSkill = matchesSkill(reqSkill.name, candidateSkillPool);

    if (hasSkill) {
      matchedWeight += reqSkill.weight;
      verifiedSkills.push(reqSkill.name);
      const baseAxis = explicitMention ? 76 : 68;
      const computedLevel = Math.min(96, Math.max(48, baseAxis + expRadarBoost + knowledgeOffset));
      radarData.push({
        skill: reqSkill.radarLabel,
        current: computedLevel,
        required: 85
      });
    } else {
      missingSkills.push(reqSkill.name);
      const baseGap = reqSkill.category === 'safety' ? 34 : 24;
      const computedGap = Math.min(
        62,
        Math.max(15, baseGap + Math.round(expRadarBoost * 0.5) + Math.round(knowledgeOffset * 0.5))
      );
      radarData.push({
        skill: reqSkill.radarLabel,
        current: computedGap,
        required: 88,
        ...(reqSkill.unlockedByCertId ? { boostOnCertId: reqSkill.unlockedByCertId } : {})
      });
    }
  }

  // Deterministic weighted-matching formula reflecting user capability & knowledge
  const expBonus = Math.min(10, Math.max(0, (expYears - 1) * 2));
  const knowledgeScoreBonus = Math.round(knowledgeOffset * 0.5);
  const rawScore = totalWeight > 0 ? Math.round((matchedWeight / totalWeight) * 100) : 60;
  const baseReadiness = Math.min(92, Math.max(32, rawScore + expBonus + knowledgeScoreBonus));

  const missingSet = new Set(missingSkills);
  const microCerts = roleEntry.microCerts.filter((cert) =>
    cert.unlocksSkills.some((s) => missingSet.has(s))
  );
  const finalMicroCerts = microCerts.length > 0 ? microCerts : roleEntry.microCerts;

  const district = extracted.district || userProfile?.district || 'Jaipur';
  const matchedJobs = roleEntry.jobs.map((j, idx) => ({
    ...j,
    district,
    location: idx === 0 ? `${j.location}, ${district}` : `${district} Hub`
  }));

  const currentSalary = roleEntry.currentSalary + Math.max(0, expYears - 1) * 400;
  const projectedSalary = roleEntry.projectedSalary + Math.max(0, expYears - 1) * 500;

  return {
    tradeKey: roleEntry.tradeKey,
    location: `${district}, India`,
    experienceYears: expYears,
    knowledgeLevel,
    qualification: extracted.education,
    currentTrack: roleEntry.currentTrack,
    currentSalary,
    matchedRole: roleEntry.matchedRole,
    scgjCode: roleEntry.scgjCode,
    projectedSalary,
    baseReadiness,
    readinessScore: baseReadiness,
    verificationLevel: 'Self-Reported',
    verificationBonus: 0,
    trainingCenter: `${roleEntry.trainingCenter} (${district})`,
    verifiedSkills,
    missingSkills,
    radarData,
    microCerts: finalMicroCerts,
    matchedJobs,
    scoreBreakdown: {
      matchedWeight,
      totalWeight,
      formula: `round((${matchedWeight}/${totalWeight})*100) + ${expBonus} exp + ${knowledgeScoreBonus} (${knowledgeLevel}) = ${baseReadiness}%`
    },
    extracted: {
      ...extracted,
      tradeLabel: roleEntry.tradeLabel
    },
    summaryEn: `Based on your ${knowledgeLevel} ${roleEntry.tradeLabel} capability (${expYears} yrs) in ${district}, your readiness is ${baseReadiness}% for ${roleEntry.matchedRole}. Complete a free PMKVY bridge module to unlock ₹${projectedSalary.toLocaleString('en-IN')}/mo roles.`,
    summaryHi: `${district} में आपकी ${roleEntry.tradeLabel} क्षमता (${expYears} साल, ${knowledgeLevel}) के आधार पर आप ${roleEntry.matchedRole} के लिए ${baseReadiness}% तैयार हैं। फ्री ब्रिज कोर्स करके ₹${projectedSalary.toLocaleString('en-IN')}/माह तक की ग्रीन जॉब पा सकते हैं।`,
    summaryHinglish: `${district} mein aapki ${roleEntry.tradeLabel} capability (${expYears} saal, ${knowledgeLevel}) ke hisaab se aap ${roleEntry.matchedRole} ke liye ${baseReadiness}% ready hain. Free bridge course se ₹${projectedSalary.toLocaleString('en-IN')}/mo tak ki green job mil sakti hai.`
  };
}
