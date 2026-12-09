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
});
