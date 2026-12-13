// Measure catalog for CDC PLACES county estimates (GIS-friendly format).
// key = column prefix in the CDC dataset (e.g. "obesity" -> obesity_crudeprev, obesity_adjprev).
// Labels follow CDC's measure definitions: https://www.cdc.gov/places/measure-definitions/

export const CATEGORIES = [
  "Health outcomes",
  "Health risk behaviors",
  "Prevention",
  "Health status",
  "Disability"
];

export const MEASURES = [
  // Health outcomes
  { key: "obesity", label: "Obesity", cat: "Health outcomes" },
  { key: "diabetes", label: "Diagnosed diabetes", cat: "Health outcomes" },
  { key: "bphigh", label: "High blood pressure", cat: "Health outcomes" },
  { key: "highchol", label: "High cholesterol", cat: "Health outcomes" },
  { key: "chd", label: "Coronary heart disease", cat: "Health outcomes" },
  { key: "stroke", label: "Stroke", cat: "Health outcomes" },
  { key: "copd", label: "COPD", cat: "Health outcomes" },
  { key: "casthma", label: "Current asthma", cat: "Health outcomes" },
  { key: "arthritis", label: "Arthritis", cat: "Health outcomes" },
  { key: "cancer", label: "Cancer (non-skin)", cat: "Health outcomes" },
  { key: "depression", label: "Depression", cat: "Health outcomes" },
  { key: "teethlost", label: "All teeth lost (65+)", cat: "Health outcomes" },

  // Health risk behaviors
  { key: "lpa", label: "No leisure-time physical activity", cat: "Health risk behaviors" },
  { key: "csmoking", label: "Current smoking", cat: "Health risk behaviors" },
  { key: "binge", label: "Binge drinking", cat: "Health risk behaviors" },
  { key: "sleep", label: "Short sleep (<7 hours)", cat: "Health risk behaviors" },

  // Prevention
  { key: "access2", label: "No health insurance (18–64)", cat: "Prevention" },
  { key: "checkup", label: "Routine checkup in past year", cat: "Prevention" },
  { key: "dental", label: "Dental visit in past year", cat: "Prevention" },
  { key: "bpmed", label: "Taking blood pressure medication", cat: "Prevention" },
  { key: "cholscreen", label: "Cholesterol screening", cat: "Prevention" },
  { key: "colon_screen", label: "Colorectal cancer screening", cat: "Prevention" },
  { key: "mammouse", label: "Mammography (women 50–74)", cat: "Prevention" },

  // Health status
  { key: "ghlth", label: "Fair or poor general health", cat: "Health status" },
  { key: "mhlth", label: "Frequent mental distress", cat: "Health status" },
  { key: "phlth", label: "Frequent physical distress", cat: "Health status" },

  // Disability
  { key: "disability", label: "Any disability", cat: "Disability" },
  { key: "mobility", label: "Mobility disability", cat: "Disability" },
  { key: "cognition", label: "Cognitive disability", cat: "Disability" },
  { key: "hearing", label: "Hearing disability", cat: "Disability" },
  { key: "vision", label: "Vision disability", cat: "Disability" },
  { key: "selfcare", label: "Self-care disability", cat: "Disability" },
  { key: "indeplive", label: "Independent living disability", cat: "Disability" }
];

// Field name used inside the client-side FeatureLayer.
// type: "c" = crude prevalence, "a" = age-adjusted prevalence
export const fieldName = (key, type) => `${key.toUpperCase()}_${type.toUpperCase()}`;
export const ciFieldName = (key, type) => `${key.toUpperCase()}_${type.toUpperCase()}CI`;

export const measureByKey = (key) => MEASURES.find((m) => m.key === key);
