import { prisma } from "@/lib/prisma";

/** The article sections with their workflow preset: one list for the admin and for the website's article tools. */
export function loadArticleSections() {
  return prisma.articleSection.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      color: true,
      active: true,
      workflowPresetId: true,
      workflowPreset: { select: { id: true, name: true } },
    },
    orderBy: { name: "asc" },
  });
}
