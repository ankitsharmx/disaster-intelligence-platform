/**
 * Public metadata and centralized emergency helpline directory (GIGW 3.0 alignment).
 * Helpline numbers below follow India national defaults and should be verified against
 * state SDMA / district DDMA circulars prior to field deployment.
 */
export const HELPLINES = {
  national: "112",
  ambulance: "108",
  fire: "101",
  disasterControl: "1070",
  ndrfHq: "011-24363260",
  veterinary: "1962",
  verificationNote: "Verify against official state SDMA / DDMA advisories; dial 112 first in immediate danger.",
} as const;

export const SITE = {
  name: "Apat-Rakshak",
  tagline: {
    en: "Unified Citizen Disaster & Command Portal",
    hi: "एकीकृत नागरिक आपदा व कमान पोर्टल",
  },
  owner: {
    en: "State & District Disaster Management Authority (SDMA / DDMA)",
    hi: "राज्य एवं जिला आपदा प्रबंधन प्राधिकरण (SDMA / DDMA)",
  },
  nodalOfficer: "District Emergency Operations Commander (DDMA Control Room)",
  contactEmail: "eoc-support@disastermgmt.gov",
  helpline: HELPLINES.national,
  lastReviewed: "05 December 2026",
  hosting: "Authorized Sovereign / National Disaster Data Infrastructure",
} as const;

export const isTodo = (v: string) => v.startsWith("TODO");
