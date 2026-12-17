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

export function scoreCandidateDeterministically(extracted, catalog) {
  const roleEntry = catalog[extracted.tradeKey] || catalog.electrician;
  const candidateSkillPool = Array.from(
    new Set([...(extracted.detectedSkills || []), ...(roleEntry.inherentSkills || [])])
  );

  let matchedWeight = 0;
  let totalWeight = 0;
  const verifiedSkills = [];
  const missingSkills = [];
  const radarData = [];

  for (const reqSkill of roleEntry.requiredSkills) {
    totalWeight += reqSkill.weight;
    const hasSkill = matchesSkill(reqSkill.name, candidateSkillPool);

    if (hasSkill) {
      matchedWeight += reqSkill.weight;
      verifiedSkills.push(reqSkill.name);
      radarData.push({
        skill: reqSkill.radarLabel,
        current: 85,
        required: 85
      });
    } else {
      missingSkills.push(reqSkill.name);
      radarData.push({
        skill: reqSkill.radarLabel,
        current: 30,
        required: 88,
        ...(reqSkill.unlockedByCertId ? { boostOnCertId: reqSkill.unlockedByCertId } : {})
      });
    }
  }

  // Deterministic weighted-matching formula
  const expBonus = Math.min(8, Math.max(0, (extracted.experienceYears - 1) * 2));
  const rawScore = totalWeight > 0 ? Math.round((matchedWeight / totalWeight) * 100) : 60;
  const baseReadiness = Math.min(92, Math.max(40, rawScore + expBonus));

  const missingSet = new Set(missingSkills);
  const microCerts = roleEntry.microCerts.filter((cert) =>
    cert.unlocksSkills.some((s) => missingSet.has(s))
  );
  const finalMicroCerts = microCerts.length > 0 ? microCerts : roleEntry.microCerts;

  const district = extracted.district || 'Jaipur';
  const matchedJobs = roleEntry.jobs.map((j, idx) => ({
    ...j,
    district,
    location: idx === 0 ? `${j.location}, ${district}` : `${district} Hub`
  }));

  const currentSalary = roleEntry.currentSalary + Math.max(0, extracted.experienceYears - 1) * 400;
  const projectedSalary = roleEntry.projectedSalary + Math.max(0, extracted.experienceYears - 1) * 500;

  return {
    tradeKey: roleEntry.tradeKey,
    location: `${district}, India`,
    experienceYears: extracted.experienceYears,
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
      formula: `round((${matchedWeight} / ${totalWeight}) * 100) + ${expBonus} exp = ${baseReadiness}%`
    },
    extracted: {
      ...extracted,
      tradeLabel: roleEntry.tradeLabel
    },
    summaryEn: `Your ${roleEntry.tradeLabel} experience (${extracted.experienceYears} yrs) gives you a ${baseReadiness}% weighted match for ${roleEntry.matchedRole} in ${district}. Complete a free PMKVY bridge module to unlock ₹${projectedSalary.toLocaleString('en-IN')}/mo roles.`,
    summaryHi: `${district} में आपके ${roleEntry.tradeLabel} अनुभव (${extracted.experienceYears} साल) के आधार पर आप ${roleEntry.matchedRole} के लिए ${baseReadiness}% तैयार हैं। फ्री ब्रिज कोर्स करके ₹${projectedSalary.toLocaleString('en-IN')}/माह तक की ग्रीन जॉब पा सकते हैं।`,
    summaryHinglish: `${district} mein aapke ${roleEntry.tradeLabel} experience (${extracted.experienceYears} saal) se aap ${roleEntry.matchedRole} ke liye ${baseReadiness}% ready hain. Free bridge course se ₹${projectedSalary.toLocaleString('en-IN')}/mo tak ki green job mil sakti hai.`
  };
}
