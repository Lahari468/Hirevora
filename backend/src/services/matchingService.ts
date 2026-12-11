import { normalizeSkillName } from "../utils/skillNormalizer.js";

export interface MatchBreakdownComponent {
  score: number;
  weight: number;
  weightedScore: number;
  available: boolean;
  usedFallback: boolean;
}

export interface MatchDataCompleteness {
  isComplete: boolean;
  availableComponents: number;
  totalComponents: number;
  semanticAvailable: boolean;
  skillsAvailable: boolean;
  experienceAvailable: boolean;
  hasConfirmedCandidateSkills: boolean;
  missingDataNotes: string[];
}

export interface HybridMatchEvaluation {
  matchScore: number;
  breakdown: {
    semanticSimilarity: MatchBreakdownComponent;
    skillOverlap: MatchBreakdownComponent;
    experienceFit: MatchBreakdownComponent;
  };
  matchedSkills: string[];
  missingRequiredSkills: string[];
  missingPreferredSkills: string[];
  explanation: string;
  dataCompleteness: MatchDataCompleteness;
}

export interface HybridMatchInput {
  cosineSimilarity: number | null;
  candidateConfirmedSkills: string[];
  jobRequiredSkills: string[];
  jobPreferredSkills: string[];
  candidateExperienceYears: number | null;
  jobExperienceMin: number | null;
  jobExperienceMax: number | null;
}

const WEIGHT_SEMANTIC = 0.5;
const WEIGHT_SKILLS = 0.35;
const WEIGHT_EXPERIENCE = 0.15;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function computeSemanticComponent(
  cosineSimilarity: number | null
): { component: MatchBreakdownComponent; note?: string } {
  if (cosineSimilarity === null || !Number.isFinite(cosineSimilarity)) {
    return {
      component: {
        score: 0,
        weight: WEIGHT_SEMANTIC,
        weightedScore: 0,
        available: false,
        usedFallback: true,
      },
      note: "Semantic similarity is unavailable (missing profile/job embedding or provider unavailable).",
    };
  }

  const score = clamp(round1(cosineSimilarity * 100), 0, 100);
  return {
    component: {
      score,
      weight: WEIGHT_SEMANTIC,
      weightedScore: round1(score * WEIGHT_SEMANTIC),
      available: true,
      usedFallback: false,
    },
  };
}

function canonicalSkillKey(raw: string): string {
  const canonical = normalizeSkillName(raw);
  return (canonical ?? raw.trim()).toLowerCase();
}

export function computeSkillOverlapComponent(
  candidateConfirmedSkills: string[],
  jobRequiredSkills: string[],
  jobPreferredSkills: string[]
): {
  component: MatchBreakdownComponent;
  matchedSkills: string[];
  missingRequiredSkills: string[];
  missingPreferredSkills: string[];
  hasConfirmedCandidateSkills: boolean;
  note?: string;
} {
  const candidateSet = new Set(
    candidateConfirmedSkills.map(canonicalSkillKey).filter(Boolean)
  );
  const hasConfirmedCandidateSkills = candidateSet.size > 0;

  const reqMap = new Map<string, string>();
  for (const raw of jobRequiredSkills) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = canonicalSkillKey(trimmed);
    if (!reqMap.has(key)) {
      reqMap.set(key, normalizeSkillName(trimmed) ?? trimmed);
    }
  }
  const reqUnique = Array.from(reqMap.values());

  const prefMap = new Map<string, string>();
  for (const raw of jobPreferredSkills) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = canonicalSkillKey(trimmed);
    if (!reqMap.has(key) && !prefMap.has(key)) {
      prefMap.set(key, normalizeSkillName(trimmed) ?? trimmed);
    }
  }
  const prefUnique = Array.from(prefMap.values());

  if (reqUnique.length === 0 && prefUnique.length === 0) {
    return {
      component: {
        score: 50,
        weight: WEIGHT_SKILLS,
        weightedScore: round1(50 * WEIGHT_SKILLS),
        available: false,
        usedFallback: true,
      },
      matchedSkills: [],
      missingRequiredSkills: [],
      missingPreferredSkills: [],
      hasConfirmedCandidateSkills,
      note: "Job has no structured skills listed; neutral fallback (50) used for skill overlap.",
    };
  }

  const matchedSkills: string[] = [];
  const missingRequiredSkills: string[] = [];
  const missingPreferredSkills: string[] = [];

  let totalWeight = 0;
  let matchedWeight = 0;

  for (const skill of reqUnique) {
    totalWeight += 2;
    if (candidateSet.has(canonicalSkillKey(skill))) {
      matchedWeight += 2;
      matchedSkills.push(skill);
    } else {
      missingRequiredSkills.push(skill);
    }
  }

  for (const skill of prefUnique) {
    totalWeight += 1;
    if (candidateSet.has(canonicalSkillKey(skill))) {
      matchedWeight += 1;
      matchedSkills.push(skill);
    } else {
      missingPreferredSkills.push(skill);
    }
  }

  const score = totalWeight > 0 ? clamp(round1((matchedWeight / totalWeight) * 100), 0, 100) : 50;

  const note = !hasConfirmedCandidateSkills
    ? "Candidate has no confirmed profile skills yet."
    : undefined;

  return {
    component: {
      score,
      weight: WEIGHT_SKILLS,
      weightedScore: round1(score * WEIGHT_SKILLS),
      available: hasConfirmedCandidateSkills,
      usedFallback: !hasConfirmedCandidateSkills,
    },
    matchedSkills,
    missingRequiredSkills,
    missingPreferredSkills,
    hasConfirmedCandidateSkills,
    note,
  };
}

export function computeExperienceFitComponent(
  candidateExperienceYears: number | null,
  jobExperienceMin: number | null,
  jobExperienceMax: number | null
): { component: MatchBreakdownComponent; note?: string } {
  const hasCandidateExp =
    candidateExperienceYears !== null &&
    candidateExperienceYears !== undefined &&
    Number.isFinite(candidateExperienceYears);
  const hasJobExp =
    (jobExperienceMin !== null && jobExperienceMin !== undefined) ||
    (jobExperienceMax !== null && jobExperienceMax !== undefined);

  if (!hasCandidateExp || !hasJobExp) {
    return {
      component: {
        score: 50,
        weight: WEIGHT_EXPERIENCE,
        weightedScore: round1(50 * WEIGHT_EXPERIENCE),
        available: false,
        usedFallback: true,
      },
      note: !hasCandidateExp
        ? "Candidate years of experience is not specified; neutral fallback (50) used."
        : "Job experience range is not specified; neutral fallback (50) used.",
    };
  }

  const years = candidateExperienceYears as number;
  let score = 100;

  if (jobExperienceMin !== null && years < jobExperienceMin) {
    score = Math.max(0, round1(100 - (jobExperienceMin - years) * 20));
  } else if (jobExperienceMax !== null && years > jobExperienceMax) {
    score = Math.max(60, round1(100 - (years - jobExperienceMax) * 5));
  }

  score = clamp(score, 0, 100);
  return {
    component: {
      score,
      weight: WEIGHT_EXPERIENCE,
      weightedScore: round1(score * WEIGHT_EXPERIENCE),
      available: true,
      usedFallback: false,
    },
  };
}

export function evaluateHybridMatch(input: HybridMatchInput): HybridMatchEvaluation {
  const semantic = computeSemanticComponent(input.cosineSimilarity);
  const skills = computeSkillOverlapComponent(
    input.candidateConfirmedSkills,
    input.jobRequiredSkills,
    input.jobPreferredSkills
  );
  const experience = computeExperienceFitComponent(
    input.candidateExperienceYears,
    input.jobExperienceMin,
    input.jobExperienceMax
  );

  const matchScore = clamp(
    round1(
      semantic.component.score * WEIGHT_SEMANTIC +
        skills.component.score * WEIGHT_SKILLS +
        experience.component.score * WEIGHT_EXPERIENCE
    ),
    0,
    100
  );

  const missingDataNotes = [semantic.note, skills.note, experience.note].filter(
    (n): n is string => Boolean(n)
  );

  const availableComponents =
    (semantic.component.available ? 1 : 0) +
    (skills.component.available ? 1 : 0) +
    (experience.component.available ? 1 : 0);

  const isComplete = availableComponents === 3;

  const explanationParts: string[] = [];
  if (skills.matchedSkills.length > 0) {
    explanationParts.push(
      `Matches ${skills.matchedSkills.length} skill${
        skills.matchedSkills.length === 1 ? "" : "s"
      } (${skills.matchedSkills.slice(0, 4).join(", ")}${
        skills.matchedSkills.length > 4 ? ", ..." : ""
      }).`
    );
  } else if (
    skills.missingRequiredSkills.length > 0 ||
    skills.missingPreferredSkills.length > 0
  ) {
    explanationParts.push("No confirmed skill overlap with listed job skills yet.");
  }

  if (skills.missingRequiredSkills.length > 0) {
    explanationParts.push(
      `Missing required: ${skills.missingRequiredSkills.slice(0, 4).join(", ")}${
        skills.missingRequiredSkills.length > 4 ? ", ..." : ""
      }.`
    );
  }

  if (semantic.component.available) {
    explanationParts.push(
      `Semantic profile alignment: ${semantic.component.score}%.`
    );
  }
  if (experience.component.available) {
    explanationParts.push(
      `Experience alignment: ${experience.component.score}%.`
    );
  }
  if (!isComplete) {
    explanationParts.push(
      "Compatibility score uses partial fallback values because some matching evidence is incomplete."
    );
  }

  return {
    matchScore,
    breakdown: {
      semanticSimilarity: semantic.component,
      skillOverlap: skills.component,
      experienceFit: experience.component,
    },
    matchedSkills: skills.matchedSkills,
    missingRequiredSkills: skills.missingRequiredSkills,
    missingPreferredSkills: skills.missingPreferredSkills,
    explanation: explanationParts.join(" "),
    dataCompleteness: {
      isComplete,
      availableComponents,
      totalComponents: 3,
      semanticAvailable: semantic.component.available,
      skillsAvailable: skills.component.available,
      experienceAvailable: experience.component.available,
      hasConfirmedCandidateSkills: skills.hasConfirmedCandidateSkills,
      missingDataNotes,
    },
  };
}
