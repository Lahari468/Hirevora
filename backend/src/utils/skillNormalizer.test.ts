import { describe, it, expect } from "vitest";
import { normalizeSkillList, normalizeSkillName } from "./skillNormalizer.js";

describe("skillNormalizer", () => {
  it("normalizes common aliases to canonical taxonomy names", () => {
    expect(normalizeSkillName("ts")).toBe("TypeScript");
    expect(normalizeSkillName("reactjs")).toBe("React");
    expect(normalizeSkillName("postgres")).toBe("PostgreSQL");
    expect(normalizeSkillName("k8s")).toBe("Kubernetes");
    expect(normalizeSkillName("   ")).toBeNull();
  });

  it("deduplicates aliases and preserves existing DB skill casing", () => {
    const result = normalizeSkillList(
      ["React", "reactjs", "react.js", "ts", "TypeScript", "CustomTool"],
      ["TypeScript", "CustomTool"]
    );

    expect(result).toEqual(["React", "TypeScript", "CustomTool"]);
  });

  it("normalizes expanded equivalent aliases without merging distinct technologies", () => {
    expect(normalizeSkillName("vuejs")).toBe("Vue.js");
    expect(normalizeSkillName("cicd")).toBe("CI/CD");
    expect(normalizeSkillName("dotnet")).toBe(".NET");
    expect(normalizeSkillName("kafka")).toBe("Apache Kafka");
    expect(normalizeSkillName("genai")).toBe("Generative AI");

    // Distinct technologies must stay separate
    expect(normalizeSkillName("Java")).toBe("Java");
    expect(normalizeSkillName("JavaScript")).toBe("JavaScript");
    expect(normalizeSkillName("React")).toBe("React");
    expect(normalizeSkillName("React Native")).toBe("React Native");
    expect(normalizeSkillName("ASP.NET")).toBe("ASP.NET");
  });
});
