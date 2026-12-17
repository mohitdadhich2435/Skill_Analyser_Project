const DISTRICT_LIST = [
  { aliases: ['jaipur', 'जयपुर'], city: 'Jaipur' },
  { aliases: ['kota', 'कोटा'], city: 'Kota' },
  { aliases: ['jodhpur', 'जोधपुर'], city: 'Jodhpur' },
  { aliases: ['bhiwadi', 'भिवाड़ी', 'alwar'], city: 'Bhiwadi' },
  { aliases: ['barmer', 'बाड़मेर'], city: 'Barmer' },
  { aliases: ['udaipur', 'उदयपुर'], city: 'Udaipur' },
  { aliases: ['ajmer', 'अजमेर'], city: 'Ajmer' },
  { aliases: ['chomu', 'चौमू'], city: 'Chomu' },
  { aliases: ['sikar', 'सीकर'], city: 'Sikar' },
  { aliases: ['bikaner', 'बीकानेर'], city: 'Bikaner' }
];

const TRADE_RULES = [
  { key: 'ac_technician', pattern: /(ac\b|a\/c|fridge|refrigerator|hvac|cooling|compressor|gas\s*charg|एसी|फ्रिज|कंप्रेसर)/i },
  { key: 'welder', pattern: /(weld|arc\s*weld|mig|tig|fabrication|steel\s*rack|वेल्ड|वेल्डिंग|फैब्रिकेशन)/i },
  { key: 'plumber', pattern: /(plumb|pipe\s*fit|sanitary|water\s*tank|tap|nal|प्लंबर|नल|पाइप\s*फिटिंग)/i },
  { key: 'mason', pattern: /(mason|rajmistri|brick|rcc|plaster|construction|tiles|राजमिस्त्री|मिस्त्री|चिनाई|मकान)/i },
  { key: 'agri_pump', pattern: /(pump|submersible|borewell|kheti|gaon|motor\s*wind|पंप|बोरवेल|खेती|सबमर्सिबल)/i },
  { key: 'diesel_mechanic', pattern: /(diesel|truck|bus|tractor|car\s*mechanic|4\s*wheeler|डीजल|ट्रैक्टर|ट्रक)/i },
  { key: 'bike_mechanic', pattern: /(bike|scooter|2\s*wheeler|two\s*wheeler|motorcycle|garage|mechanic|बाइक|स्कूटर|मैकेनिक)/i },
  { key: 'fitter', pattern: /(fitter|lathe|turner|machinist|gearbox|फिटर|लेथ)/i },
  { key: 'electronics_repair', pattern: /(electronics|pcb|mobile\s*repair|tv\s*repair|solder|meter\s*repair|इलेक्ट्रॉनिक्स|पीसीबी|सोल्डरिंग)/i },
  { key: 'lineman', pattern: /(lineman|pole|transformer|lt\s*line|ht\s*line|लाइनमैन|खंभा|ट्रांसफार्मर)/i },
  { key: 'carpenter', pattern: /(carpent|wood|furniture|shuttering|batai|बढ़ई|कारपेंटर|लकड़ी|फर्नीचर)/i },
  { key: 'electrician', pattern: /(electric|wireman|wiring|iti|multimeter|inverter|इलेक्ट्रीशियन|वायरमैन|बिजली|तार)/i }
];

const SKILL_KEYWORDS = [
  { pattern: /wiring|wireman|बिजली|तार/i, skill: 'AC House Wiring' },
  { pattern: /multimeter|clamp\s*meter|मल्टीमीटर/i, skill: 'Multimeter Diagnostics' },
  { pattern: /safety|ppe|earthing|सेफ्टी|अर्थिंग/i, skill: 'Circuit Safety & PPE' },
  { pattern: /dc\s*inverter|solar|सोलर|इन्वर्टर/i, skill: 'DC-to-AC String Inverters' },
  { pattern: /bike|scooter|mechanical|बाइक|स्कूटर/i, skill: 'Mechanical Assembly & Tools' },
  { pattern: /brake|clutch|suspension|ब्रेक/i, skill: 'Brake, Suspension & Hub Drive' },
  { pattern: /bms|lithium|battery|बैटरी/i, skill: 'Li-Ion Battery BMS & HV Safety' },
  { pattern: /brazing|copper|कॉपर/i, skill: 'Copper Brazing & Pressure Test' },
  { pattern: /gas\s*charg|vacuum|refrigerant|गैस/i, skill: 'Vacuuming & Refrigerant Charging' },
  { pattern: /weld|arc|mig|वेल्ड/i, skill: 'Arc / MIG Structural Welding' },
  { pattern: /plumb|pipe|cpvc|upvc|पाइप|प्लंबर/i, skill: 'UPVC / CPVC & GI Pipe Fitting' },
  { pattern: /pump|submersible|motor|पंप|मोटर/i, skill: 'Submersible Motor & Borewell Pull' },
  { pattern: /starter|relay|panel|स्टार्टर/i, skill: 'Starter & Relay Wiring' },
  { pattern: /solder|pcb|board|सोल्डर/i, skill: 'SMD / PCB Soldering & Testing' },
  { pattern: /mason|rcc|brick|plaster|चिनाई|राजमिस्त्री/i, skill: 'RCC Anchor & Civil Foundation' },
  { pattern: /blueprint|fitting|gear|फिटर/i, skill: 'Engineering Blueprint Reading' },
  { pattern: /saw|wood|frame|बढ़ई|लकड़ी/i, skill: 'Precision Layout & Power Saw' },
  { pattern: /line|pole|cable|लाइन/i, skill: 'LT/HT Overhead & ABC Cabling' }
];

function ruleBasedExtract(transcript, hints = {}) {
  const text = String(transcript || '').trim();
  const lower = text.toLowerCase();

  let tradeKey = 'electrician';
  for (const rule of TRADE_RULES) {
    if (rule.pattern.test(text)) {
      tradeKey = rule.key;
      break;
    }
  }

  let district = hints.district || 'Jaipur';
  for (const d of DISTRICT_LIST) {
    if (d.aliases.some((alias) => lower.includes(alias))) {
      district = d.city;
      break;
    }
  }

  const expMatch = text.match(/(\d{1,2})\s*(?:\+?\s*)?(?:years?|yrs?|yr|saal|साल|वर्ष)/i);
  const experienceYears = expMatch
    ? Math.min(25, Math.max(0, parseInt(expMatch[1], 10)))
    : typeof hints.experienceYears === 'number'
      ? Math.min(25, Math.max(0, hints.experienceYears))
      : 2;

  let education = 'Skilled Trade Experience';
  if (/diploma|polytechnic|डिप्लोमा/i.test(lower)) education = 'Polytechnic Diploma';
  else if (/iti|आईटीआई/i.test(lower)) education = 'ITI Certified';
  else if (/12th|12वीं/i.test(lower)) education = '12th Pass';
  else if (/10th|10वीं/i.test(lower)) education = '10th Pass';
  else if (/8th|8वीं/i.test(lower)) education = '8th Pass';

  const detectedSkills = SKILL_KEYWORDS.filter((k) => k.pattern.test(text)).map((k) => k.skill);

  return {
    tradeKey,
    education,
    experienceYears,
    detectedSkills,
    district,
    extractorSource: 'rule-engine'
  };
}

async function callGeminiExtractor(transcript, validTradeKeys) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const prompt = `Extract structured JSON for an Indian blue-collar worker from this spoken text: "${transcript}".
Return ONLY valid JSON with keys:
{
  "tradeKey": one of [${validTradeKeys.join(', ')}],
  "education": short string (e.g. "ITI Certified", "10th Pass", "Skilled Trade Experience"),
  "experienceYears": integer (0 to 25),
  "detectedSkills": array of short English skill phrases mentioned,
  "district": Indian city/district name (default "Jaipur" if absent)
}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
        })
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) return null;
    const parsed = JSON.parse(rawJson);
    if (!validTradeKeys.includes(parsed.tradeKey)) return null;
    return {
      tradeKey: parsed.tradeKey,
      education: String(parsed.education || 'Skilled Trade Experience'),
      experienceYears: Math.min(25, Math.max(0, Number(parsed.experienceYears) || 2)),
      detectedSkills: Array.isArray(parsed.detectedSkills) ? parsed.detectedSkills.map(String) : [],
      district: String(parsed.district || 'Jaipur'),
      extractorSource: 'gemini'
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function extractTradeEntities(transcript, validTradeKeys, hints = {}) {
  const fallback = ruleBasedExtract(transcript, hints);

  try {
    const llmResult = await callGeminiExtractor(transcript, validTradeKeys);
    if (llmResult) {
      return {
        ...llmResult,
        district: hints.district && llmResult.district === 'Jaipur' ? hints.district : llmResult.district,
        detectedSkills: Array.from(new Set([...llmResult.detectedSkills, ...fallback.detectedSkills]))
      };
    }
  } catch {
    // Seamless rule-engine fallback when offline or unconfigured
  }

  return fallback;
}
