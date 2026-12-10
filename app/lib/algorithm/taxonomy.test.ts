import { describe, it, expect } from "vitest";
import { topicForTag, topicsForTags, aliasesForTopic, TOPICS } from "./taxonomy";

describe("taxonomy", () => {
  it("has unique ids and valid parents", () => {
    const ids = TOPICS.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TOPICS) if (t.parent) expect(ids).toContain(t.parent);
  });
  it("maps synonyms, case, spaces and # to one topic", () => {
    expect(topicForTag("Soccer")).toBe("sports");
    expect(topicForTag("#FOOTBALL")).toBe("sports");
    expect(topicForTag("Machine Learning")).toBe("ai");
    expect(topicForTag("start up")).toBe("startups");
    expect(topicForTag("mental health")).toBe("health");
  });
  it("unknown tags pass through as null", () => {
    expect(topicForTag("zzqqxx")).toBeNull();
    expect(topicForTag("")).toBeNull();
  });
  it("rolls up to parent and normalises weights", () => {
    const t = topicsForTags(["chatgpt", "llm", "football"]);
    expect(t.map(x => x.topicId)).toEqual(expect.arrayContaining(["ai", "tech", "sports"]));
    expect(t.reduce((s, x) => s + x.weight, 0)).toBeCloseTo(1, 1);
  });
  it("caps topics and handles empty", () => {
    expect(topicsForTags(["football", "music", "food", "travel"], 2)).toHaveLength(2);
    expect(topicsForTags([])).toEqual([]);
    expect(topicsForTags(["zzqqxx"])).toEqual([]);
  });
  it("expands parent topic to child aliases", () => {
    const a = aliasesForTopic("tech");
    expect(a).toContain("chatgpt");
    expect(a).toContain("software");
    expect(aliasesForTopic("ai")).not.toContain("software");
  });
});
