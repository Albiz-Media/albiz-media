import { describe, expect, it } from "vitest";
import { getTopic } from "@/app/lib/algorithm/taxonomy";
import { SETUP_TOPICS, listTopics } from "./getting-started";

describe("getting-started topics", () => {
  it("are the 12 of the website's Set up your feed, each a ranking taxonomy topic", async () => {
    expect(SETUP_TOPICS).toHaveLength(12);
    for (const topic of SETUP_TOPICS) expect(getTopic(topic.id), topic.id).toBeDefined();
    expect(new Set(SETUP_TOPICS.map((t) => t.id)).size).toBe(12);
    expect(await listTopics()).toEqual(SETUP_TOPICS);
  });
});
