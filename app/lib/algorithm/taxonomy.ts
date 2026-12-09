// Canonical topic taxonomy (plan D10). Two levels (category → subtopic), stable ids,
// alias-based; the stored `tags` stay exactly as authored. A content item's topics are
// computed in code from its tags, so edits to this file apply immediately (no backfill).
// Same model the large platforms use: a curated hierarchy + synonym map + roll-up to parents,
// with unknown tags passing through untouched as free tags.
import { canonicaliseTag } from "./topics/aggregator";

export interface TopicDef { id: string; label: string; parent?: string; aliases: string[] }

// Ids of the 12 existing onboarding topics (tech, business, ai, marketing, design, science,
// health, entertainment, sports, news, policy, economy) are kept so saved interests still match.
export const TOPICS: TopicDef[] = [
  // ── Level 1 ──
  { id: "tech", label: "Technology", aliases: ["technology", "tech", "software", "hardware", "gadgets", "engineering", "programming", "coding", "devops", "saas", "apps"] },
  { id: "business", label: "Business", aliases: ["business", "entrepreneurship", "management", "leadership", "b2b", "smallbusiness", "industry"] },
  { id: "finance", label: "Finance & Investing", aliases: ["finance", "investing", "investment", "stocks", "stockmarket", "trading", "personalfinance", "banking", "fintech", "mutualfunds", "wealth"] },
  { id: "news", label: "News", aliases: ["news", "breakingnews", "headlines", "currentaffairs", "world", "worldnews"] },
  { id: "sports", label: "Sports", aliases: ["sports", "sport", "football", "soccer", "futbol", "cricket", "basketball", "nba", "tennis", "f1", "formula1", "olympics", "athletics", "rugby", "baseball", "kabaddi"] },
  { id: "entertainment", label: "Entertainment", aliases: ["entertainment", "movies", "movie", "film", "cinema", "tv", "television", "series", "celebrity", "bollywood", "hollywood", "webseries", "streaming"] },
  { id: "music", label: "Music", aliases: ["music", "songs", "song", "singer", "concert", "hiphop", "rap", "pop", "rock", "edm", "playlist"] },
  { id: "food", label: "Food & Cooking", aliases: ["food", "cooking", "recipe", "recipes", "foodie", "baking", "restaurant", "streetfood", "cuisine", "chef"] },
  { id: "travel", label: "Travel", aliases: ["travel", "tourism", "vacation", "trip", "roadtrip", "backpacking", "wanderlust", "holiday", "hotels"] },
  { id: "health", label: "Health & Fitness", aliases: ["health", "medicine", "wellness", "wellbeing", "fitness", "workout", "gym", "yoga", "nutrition", "diet", "mentalhealth", "healthcare", "running"] },
  { id: "education", label: "Education & Careers", aliases: ["education", "learning", "study", "students", "university", "college", "exams", "careers", "career", "jobs", "hiring", "skills", "upskilling"] },
  { id: "science", label: "Science", aliases: ["science", "research", "physics", "chemistry", "biology", "space", "astronomy", "nasa", "isro", "climate", "environment", "sustainability"] },
  { id: "fashion", label: "Fashion & Beauty", aliases: ["fashion", "beauty", "style", "makeup", "skincare", "outfit", "ootd", "streetwear", "jewellery", "jewelry"] },
  { id: "lifestyle", label: "Lifestyle", aliases: ["lifestyle", "selfcare", "productivity", "motivation", "minimalism", "mindfulness", "habits"] },
  { id: "design", label: "Art & Design", aliases: ["design", "art", "ui", "ux", "graphicdesign", "illustration", "photography", "drawing", "painting", "architecture", "creative"] },
  { id: "gaming", label: "Gaming", aliases: ["gaming", "games", "gamer", "esports", "playstation", "xbox", "pubg", "minecraft", "bgmi", "valorant"] },
  { id: "auto", label: "Automotive", aliases: ["auto", "automotive", "cars", "car", "bikes", "motorcycle", "ev", "electricvehicles", "supercars"] },
  { id: "home", label: "Home & Family", aliases: ["home", "family", "parenting", "kids", "diy", "gardening", "interiordesign", "homedecor", "pets", "dogs", "cats", "relationships"] },
  { id: "humor", label: "Humor & Memes", aliases: ["humor", "humour", "memes", "meme", "funny", "comedy", "jokes", "standup"] },
  { id: "culture", label: "Faith & Culture", aliases: ["culture", "faith", "religion", "festival", "festivals", "tradition", "spirituality", "history", "language"] },
  { id: "policy", label: "Politics & Policy", aliases: ["policy", "politics", "government", "elections", "law", "legal", "geopolitics", "diplomacy"] },
  { id: "economy", label: "Economy", aliases: ["economy", "economics", "inflation", "gdp", "tariffs", "trade", "markets", "globaleconomy"] },
  // ── Level 2 ──
  { id: "ai", label: "AI", parent: "tech", aliases: ["ai", "artificialintelligence", "machinelearning", "deeplearning", "llm", "chatgpt", "genai", "generativeai", "openai", "aitools"] },
  { id: "cybersecurity", label: "Cybersecurity", parent: "tech", aliases: ["cybersecurity", "infosec", "security", "hacking", "privacy", "databreach"] },
  { id: "web3", label: "Crypto & Web3", parent: "tech", aliases: ["crypto", "web3", "blockchain", "bitcoin", "ethereum", "nft", "defi", "cryptocurrency"] },
  { id: "startups", label: "Startups", parent: "business", aliases: ["startup", "startups", "founders", "founder", "venturecapital", "vc", "fundraising", "solopreneur", "bootstrapping"] },
  { id: "marketing", label: "Marketing", parent: "business", aliases: ["marketing", "sales", "growth", "advertising", "branding", "seo", "socialmedia", "contentmarketing", "digitalmarketing"] },
  { id: "ecommerce", label: "E-commerce", parent: "business", aliases: ["ecommerce", "retail", "dropshipping", "shopify", "amazon", "onlineshopping"] },
  { id: "realestate", label: "Real Estate", parent: "finance", aliases: ["realestate", "property", "housing", "mortgage", "reits"] },
];

const BY_ID = new Map(TOPICS.map(t => [t.id, t]));
const norm = (s: string) => s.toLowerCase().replace(/^#+/, "").replace(/[\s_\-.&]+/g, "");

// alias (normalised: lower-case, no spaces/punctuation) → topic id. First definition wins.
const ALIAS = new Map<string, string>();
for (const t of TOPICS) for (const a of [t.id, t.label, ...t.aliases]) { const k = norm(a); if (k && !ALIAS.has(k)) ALIAS.set(k, t.id); }

export function getTopic(id: string): TopicDef | undefined { return BY_ID.get(id); }

/** Topic id for a single tag, or null if the tag is unknown (it then stays a free tag). */
export function topicForTag(rawTag: string): string | null {
  if (!rawTag) return null;
  return ALIAS.get(norm(rawTag)) ?? ALIAS.get(norm(canonicaliseTag(rawTag))) ?? null;
}

export interface TopicWeight { topicId: string; weight: number }

/**
 * Topics of an item from its tags. Each matching tag adds 1 to its topic and 0.5 to the
 * parent (roll-up); weights are normalised to sum to 1 and capped to `max` topics. Unknown
 * tags are ignored here (they remain in `tags`).
 */
export function topicsForTags(tags: Array<string | null | undefined>, max = 3): TopicWeight[] {
  const raw = new Map<string, number>();
  const seen = new Set<string>();
  for (const tag of tags) {
    if (!tag) continue;
    const id = topicForTag(tag);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    raw.set(id, (raw.get(id) ?? 0) + 1);
    const parent = BY_ID.get(id)?.parent;
    if (parent) raw.set(parent, (raw.get(parent) ?? 0) + 0.5);
  }
  const top = [...raw.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, Math.max(1, max));
  const total = top.reduce((s, [, w]) => s + w, 0);
  return total ? top.map(([topicId, w]) => ({ topicId, weight: +(w / total).toFixed(3) })) : [];
}

/** Lower-case alias set for a topic and its children — for `lower_text_array(tags) && $aliases`. */
export function aliasesForTopic(topicId: string): string[] {
  const ids = new Set<string>([topicId]);
  for (const t of TOPICS) if (t.parent === topicId) ids.add(t.id);
  const out = new Set<string>();
  for (const id of ids) {
    const t = BY_ID.get(id);
    if (!t) continue;
    for (const a of [t.id, t.label, ...t.aliases]) out.add(a.toLowerCase());
  }
  return [...out];
}
