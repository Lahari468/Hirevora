import { describe, it, expect } from "vitest";
import { evaluateHybridMatch } from "./matchingService.js";

describe("Phase 30 — Hybrid Matching Engine", () => {
  it("computes 0.50 * Semantic + 0.35 * SkillOverlap + 0.15 * ExperienceFit within [0, 100]", () => {
    const result = evaluateHybridMatch({
      cosineSimilarity: 0.8, // 80
      candidateConfirmedSkills: ["TypeScript", "PostgreSQL", "Docker"],
      jobRequiredSkills: ["TypeScript", "PostgreSQL"], // 2*2 = 4 matched
      jobPreferredSkills: ["Docker", "Redis"], // 1 matched, 1 missing => total weight 6, matched 5 => 83.3
      candidateExperienceYears: 4,
      jobExperienceMin: 3,
      jobExperienceMax: 6, // 100
    });

    expect(result.breakdown.semanticSimilarity.score).toBe(80);
    expect(result.breakdown.skillOverlap.score).toBe(83.3);
    expect(result.breakdown.experienceFit.score).toBe(100);
    // 0.50*80 + 0.35*83.3 + 0.15*100 = 40 + 29.155 + 15 = 84.2
    expect(result.matchScore).toBe(84.2);
    expect(result.matchedSkills).toEqual(["TypeScript", "PostgreSQL", "Docker"]);
    expect(result.missingRequiredSkills).toEqual([]);
    expect(result.missingPreferredSkills).toEqual(["Redis"]);
    expect(result.dataCompleteness.isComplete).toBe(true);
    expect(result.explanation.toLowerCase()).not.toContain("probability");
  });

  it("weights required skills higher (2x) than preferred skills (1x)", () => {
    const onlyRequiredMatched = evaluateHybridMatch({
      cosineSimilarity: 0.5,
      candidateConfirmedSkills: ["TypeScript"],
      jobRequiredSkills: ["TypeScript"],
      jobPreferredSkills: ["GraphQL"],
      candidateExperienceYears: 3,
      jobExperienceMin: 2,
      jobExperienceMax: 5,
    });

    const onlyPreferredMatched = evaluateHybridMatch({
      cosineSimilarity: 0.5,
      candidateConfirmedSkills: ["GraphQL"],
      jobRequiredSkills: ["TypeScript"],
      jobPreferredSkills: ["GraphQL"],
      candidateExperienceYears: 3,
      jobExperienceMin: 2,
      jobExperienceMax: 5,
    });

    // 2/3 = 66.7 vs 1/3 = 33.3
    expect(onlyRequiredMatched.breakdown.skillOverlap.score).toBe(66.7);
    expect(onlyPreferredMatched.breakdown.skillOverlap.score).toBe(33.3);
    expect(onlyRequiredMatched.matchScore).toBeGreaterThan(onlyPreferredMatched.matchScore);
  });

  it("handles missing experience and unavailable embeddings via explicit fallbacks without inventing values", () => {
    const result = evaluateHybridMatch({
      cosineSimilarity: null,
      candidateConfirmedSkills: [],
      jobRequiredSkills: ["TypeScript"],
      jobPreferredSkills: [],
      candidateExperienceYears: null,
      jobExperienceMin: 2,
      jobExperienceMax: 5,
    });

    expect(result.breakdown.semanticSimilarity.available).toBe(false);
    expect(result.breakdown.semanticSimilarity.score).toBe(0);
    expect(result.breakdown.experienceFit.available).toBe(false);
    expect(result.breakdown.experienceFit.score).toBe(50);
    expect(result.dataCompleteness.isComplete).toBe(false);
    expect(result.dataCompleteness.hasConfirmedCandidateSkills).toBe(false);
    expect(result.dataCompleteness.missingDataNotes.length).toBeGreaterThanOrEqual(2);
    expect(result.explanation).toContain("partial fallback");
  });

  it("penalizes under-experienced candidates proportionally and tapers overqualified candidates", () => {
    const under = evaluateHybridMatch({
      cosineSimilarity: 0.5,
      candidateConfirmedSkills: ["TypeScript"],
      jobRequiredSkills: ["TypeScript"],
      jobPreferredSkills: [],
      candidateExperienceYears: 1,
      jobExperienceMin: 4, // 3 years short => 100 - 60 = 40
      jobExperienceMax: 6,
    });
    expect(under.breakdown.experienceFit.score).toBe(40);

    const over = evaluateHybridMatch({
      cosineSimilarity: 0.5,
      candidateConfirmedSkills: ["TypeScript"],
      jobRequiredSkills: ["TypeScript"],
      jobPreferredSkills: [],
      candidateExperienceYears: 10,
      jobExperienceMin: 2,
      jobExperienceMax: 6, // 4 years over => 100 - 20 = 80
    });
    expect(over.breakdown.experienceFit.score).toBe(80);
  });

  it("matches canonical skill aliases case-insensitively across candidate and job skills", () => {
    const result = evaluateHybridMatch({
      cosineSimilarity: 0.8,
      candidateConfirmedSkills: ["React", "node", "POSTGRES", "JS"],
      jobRequiredSkills: ["React.js", "Node.js", "PostgreSQL"],
      jobPreferredSkills: ["JavaScript"],
      candidateExperienceYears: 3,
      jobExperienceMin: 2,
      jobExperienceMax: 5,
    });

    expect(result.breakdown.skillOverlap.score).toBe(100);
    expect(result.matchedSkills).toEqual([
      "React",
      "Node.js",
      "PostgreSQL",
      "JavaScript",
    ]);
    expect(result.missingRequiredSkills).toEqual([]);
    expect(result.missingPreferredSkills).toEqual([]);
  });

  it("deduplicates duplicate aliases in the same list and prioritizes required over preferred aliases", () => {
    const result = evaluateHybridMatch({
      cosineSimilarity: 0.5,
      candidateConfirmedSkills: ["React"],
      jobRequiredSkills: ["React", "React.js", "reactjs"],
      jobPreferredSkills: ["react.js", "Docker"],
      candidateExperienceYears: 3,
      jobExperienceMin: 2,
      jobExperienceMax: 5,
    });

    // Required: React (2), Preferred: Docker (1) => matched 2 / 3 = 66.7
    expect(result.breakdown.skillOverlap.score).toBe(66.7);
    expect(result.matchedSkills).toEqual(["React"]);
    expect(result.missingRequiredSkills).toEqual([]);
    expect(result.missingPreferredSkills).toEqual(["Docker"]);
  });
});
