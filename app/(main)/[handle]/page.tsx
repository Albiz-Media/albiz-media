"use client";

import { ReportMenuItem } from "@/app/components/ReportPost";
import ReportPersonDialog from "@/app/components/ReportPerson";
import { UpgradeUnlessPending, CIRCLE_REQUESTED_EVENT } from "@/app/components/UpgradeUnlessPending";
import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter, useSearchParams, usePathname } from "next/navigation";
import { sanitizeHtml, looksLikeHtml } from '@/lib/html-sanitize';
import { useContentTranslation } from "@/app/lib/useContentTranslation";
import { useState, useContext, useEffect, useRef, useMemo } from "react";
import {
  ArrowLeft,
  MapPin,
  Globe,
  Calendar,
  Eye,
  EyeOff,
  Heart,
  MessageCircle,
  Share2,
  MoreHorizontal,
  MoreVertical,
  Bookmark,
  Users,
  Briefcase,
  GraduationCap,
  Shield,
  Flag,
  Crown,
  Trophy,
  Flame,
  Zap,
  TrendingUp,
  DollarSign,
  BarChart3,
  Building2,
  ExternalLink,
  Circle,
  Check,
  Mail,
  X,
  Loader2,
  AtSign,
  Pencil,
  Plus,
  Trash2,
  Camera,
  ChevronRight,
  ChevronLeft,
  Bold,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  ImagePlus,
  Smile,
  Hash,
  ArrowUp,
  ChevronDown,
  Search,
  FileText,
  LayoutList,
  LayoutGrid,
  CircleDashed,
} from "lucide-react";
import { FollowingContext, AuthContext, StoryContext } from "@/app/lib/contexts";
import { users, posts } from "@/app/lib/data";
import { RightSidebar, AlbizLogo, SaveBookmarkButton, SuggestedProfiles, CommentThread, TranslateControl } from "@/app/lib/shared-components";
import { useComments, type CommentsAdapter } from "@/app/lib/useComments";
import { AdminModal, Dropdown } from "@/app/components/Overlays";
import { isNative, copyToClipboard, showToast } from "@/app/lib/capacitor";
import { getUserTimezone, formatDate } from "@/app/lib/format-date";

import { api } from "@/app/lib/api";
import { track } from "@/app/lib/tracker";
import { CircleUpgradeFormData } from "@/types/circle-upgrade";
import CircleUpgradeForm from "@/components/CircleUpgradeForm";
import { Country, State, City } from "country-state-city";
import AvatarOptionsModal from "@/app/components/AvatarOptionsModal";
import AvatarCropModal from "@/app/components/AvatarCropModal";
import { Avatar } from "@/app/components/Avatar";
import { PostMediaCarousel, CircleOnlyBadge } from "@/app/components/PostMediaCarousel";
import { Camera as CapacitorCamera, CameraResultType, CameraSource } from "@capacitor/camera";

// ─── Seeded random for deterministic data ───

function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function pick<T>(arr: T[], rand: () => number): T {
  return arr[Math.floor(rand() * arr.length)];
}

function pickN<T>(arr: T[], n: number, rand: () => number): T[] {
  const shuffled = [...arr].sort(() => rand() - 0.5);
  return shuffled.slice(0, n);
}

function formatNumber(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
  return n.toString();
}

// ─── Profile Data Generator ───

function generateProfileData(userId: number, isRealOrCircle?: boolean) {
  const rand = seededRandom(userId * 7919);

  const companies = [
    "Google", "Meta", "Apple", "Microsoft", "Amazon", "Tesla", "SpaceX",
    "Stripe", "Airbnb", "Shopify", "Coinbase", "Databricks", "Figma",
    "Notion", "Discord", "Canva", "Zerodha", "Zepto", "CRED", "Razorpay",
    "Flipkart", "Ola", "Swiggy", "Byju's", "OpenAI", "Anthropic",
    "NVIDIA", "Netflix", "Spotify", "Uber", "Palantir", "Snowflake",
  ];

  const roles = [
    "CEO", "CTO", "Co-founder", "VP of Engineering", "Head of Product",
    "Principal Engineer", "Director of AI", "Chief Scientist",
    "Managing Partner", "General Partner", "Senior Advisor",
    "Head of Strategy", "President", "COO",
  ];

  const schools = [
    "Stanford University", "MIT", "Harvard Business School", "IIT Bombay",
    "IIT Delhi", "IIT Madras", "Wharton School", "Cambridge University",
    "Oxford University", "UC Berkeley", "Carnegie Mellon", "Georgia Tech",
    "Yale University", "Princeton University", "Columbia University",
    "NUS Singapore", "INSEAD", "London Business School",
  ];

  const degrees = [
    "B.Tech Computer Science", "M.S. Computer Science", "MBA",
    "B.S. Electrical Engineering", "Ph.D. Machine Learning",
    "M.S. Data Science", "B.A. Economics", "M.S. Finance",
    "B.Tech Mechanical Engineering", "M.A. Public Policy",
  ];

  const allSkills = [
    "Leadership", "Product Strategy", "Machine Learning", "Cloud Architecture",
    "Fundraising", "Team Building", "Public Speaking", "AI Infrastructure",
    "Go-to-Market", "Full-Stack Development", "Data Engineering", "DevOps",
    "Blockchain", "Venture Capital", "M&A Strategy", "Growth Hacking",
    "System Design", "React / Next.js", "Python", "Rust", "TypeScript",
    "Kubernetes", "Business Development", "Financial Modeling",
  ];

  const allInterests = [
    "Artificial Intelligence", "Startups", "Venture Capital", "Space Technology",
    "Climate Tech", "Web3", "Open Source", "Mentorship", "Podcasting",
    "Angel Investing", "DeFi", "Quantum Computing", "Robotics",
    "Biotech", "EdTech", "HealthTech", "Gaming", "Photography",
  ];

  const locations = [
    "San Francisco, CA", "New York, NY", "Austin, TX", "Seattle, WA",
    "Bangalore, India", "Mumbai, India", "London, UK", "Singapore",
    "Dubai, UAE", "Berlin, Germany", "Toronto, Canada", "Palo Alto, CA",
    "Mountain View, CA", "Los Angeles, CA",
  ];

  const bios = [
    "Building the future one product at a time. Deeply passionate about technology and its potential to transform industries. Believer in first-principles thinking and long-term compounding.",
    "Serial builder. Obsessed with solving hard problems at scale. Previously built and scaled products used by millions. Now focused on what's next.",
    "Technology leader with a track record of turning ambitious ideas into reality. Passionate about empowering teams and creating lasting impact through innovation.",
    "Entrepreneur at heart, engineer by training. Spent the last decade at the intersection of technology and business. Always looking for the next big challenge.",
    "Dedicated to pushing the boundaries of what's possible. Combining deep technical expertise with business acumen to build category-defining companies.",
    "Passionate about connecting people, ideas, and capital. Helping founders navigate the journey from zero to one and beyond.",
    "Driven by curiosity and a desire to make meaningful contributions. Focused on leveraging technology to solve real-world problems at scale.",
    "Leader, builder, and lifelong learner. Committed to excellence in everything — from product development to team culture.",
  ];

  const location = pick(locations, rand);
  const bio = pick(bios, rand);
  const joinMonth = pick(["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], rand);
  const joinYear = 2022 + Math.floor(rand() * 3);

  const experience: any[] = [];

  const education: any[] = [];

  const skills: string[] = [];
  const interests: string[] = [];

  const followersNum = 1000 + Math.floor(rand() * 5000000);
  const followingNum = 200 + Math.floor(rand() * 2000);
  const postsNum = 50 + Math.floor(rand() * 2000);

  const netWorthValues = ["$500K", "$1.2M", "$2.8M", "$5M", "$12M", "$25M", "$50M", "$100M", "$500M", "$1B", "$5B", "$10B"];
  const netWorth = pick(netWorthValues, rand);

  const globalRank = 10 + Math.floor(rand() * 5000);
  const sectorRank = 5 + Math.floor(rand() * 200);
  const categoryRank = 1 + Math.floor(rand() * 50);

  const profileViews = formatNumber(5000 + Math.floor(rand() * 100000));
  const searchAppearances = formatNumber(1000 + Math.floor(rand() * 50000));

  const userPosts: any[] = [];

  const communities = [
    { id: 1, name: "YC Founders Network", members: "2.4k", avatar: "https://picsum.photos/seed/comm-yc/200" },
    { id: 2, name: "AI Builders Collective", members: "8.1k", avatar: "https://picsum.photos/seed/comm-ai/200" },
    { id: 3, name: "Startup Founders India", members: "12k", avatar: "https://picsum.photos/seed/comm-india/200" },
    { id: 4, name: "Climate Tech Alliance", members: "3.2k", avatar: "https://picsum.photos/seed/comm-climate/200" },
    { id: 5, name: "Product Leaders", members: "5.6k", avatar: "https://picsum.photos/seed/comm-product/200" },
    { id: 6, name: "Web3 Builders", members: "4.2k", avatar: "https://picsum.photos/seed/comm-web3/200" },
  ];

  const selectedCommunities = pickN(communities, 2 + Math.floor(rand() * 2), rand).map((c, i) => ({
    ...c,
    id: i + 1,
    role: pick(["Member", "Moderator", "Admin", "Member"], rand),
  }));

  const badges = pickN([
    { label: "Early Adopter", color: "#F44444" },
    { label: "Top Creator", color: "#8B5CF6" },
    { label: "Circle Pioneer", color: "#F97316" },
    { label: "Verified Pro", color: "#10B981" },
    { label: "Thought Leader", color: "#3B82F6" },
    { label: "Community Builder", color: "#EC4899" },
    { label: "Power User", color: "#6366F1" },
    { label: "Trendsetter", color: "#14B8A6" },
  ], 3 + Math.floor(rand() * 3), rand).map((b, i) => ({ ...b, id: i + 1 }));

  const awardsList = [
    { title: "Forbes 30 Under 30", category: "Technology" },
    { title: "TechCrunch Disrupt Finalist", category: "Startup Battlefield" },
    { title: "Inc. 5000 Fastest Growing", category: "Business Growth" },
    { title: "TIME 100 Next", category: "Emerging Leaders" },
    { title: "Bloomberg 50", category: "Business" },
    { title: "Wired Innovation Fellow", category: "Technology" },
  ];
  const selectedAwards = pickN(awardsList, 2 + Math.floor(rand() * 2), rand).map((a, i) => ({
    ...a,
    id: i + 1,
    year: String(2022 + Math.floor(rand() * 3)),
    description: pick([
      "Recognized for exceptional leadership and innovation in the technology sector.",
      "Selected among thousands of nominees for outstanding contributions to the industry.",
      "Honored for building products that positively impact millions of people worldwide.",
    ], rand),
  }));

  const milestones = Array.from({ length: 3 + Math.floor(rand() * 2) }, (_: undefined, i: number) => ({
    id: i + 1,
    title: pick([
      `${formatNumber(followersNum)} followers on Albiz`,
      "Featured in major publication",
      "Launched new product",
      "Closed funding round",
      "Reached 1M users",
      "Expanded to new market",
      "Hit profitability",
      "Joined advisory board",
    ], rand),
    date: pick(["Jan", "Mar", "Jun", "Aug", "Oct", "Dec"], rand) + ` ${2024 + Math.floor(rand() * 2)}`,
    description: pick([
      "A significant milestone in the journey.",
      "Marking a new chapter of growth and impact.",
      "The result of years of focused effort and collaboration.",
    ], rand),
  }));

  // Mutual connections: pick other users (not self)
  const otherUsers = users.filter(u => u.id !== userId);
  const mutualConnections = pickN(otherUsers, Math.min(4, otherUsers.length), rand).map(u => ({
    id: u.id,
    name: u.name,
    handle: u.handle,
    avatar: u.avatar,
    title: u.title,
    mutualCount: 5 + Math.floor(rand() * 40),
  }));

  // Story highlights
  const highlights: any[] = [];

  return {
    bio,
    location,
    website: "https://example.com",
    joinedDate: `Joined ${joinMonth} ${joinYear}`,
    followers: isRealOrCircle ? "0" : formatNumber(followersNum),
    following: isRealOrCircle ? "0" : formatNumber(followingNum),
    postsCount: isRealOrCircle ? "0" : formatNumber(postsNum),
    netWorth,
    globalRank: `#${globalRank.toLocaleString()}`,
    sectorRank: `#${sectorRank.toLocaleString()}`,
    categoryRank: `#${categoryRank.toLocaleString()}`,
    profileViews,
    searchAppearances,
    experience,
    education,
    skills,
    interests,
    userPosts,
    communities: selectedCommunities,
    badges,
    awards: selectedAwards,
    milestones,
    mutualConnections,
    highlights,
  };
}

// ─── Components ───

function VerifiedBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`relative inline-flex items-center justify-center ${className}`}>
      <Circle className="w-3.5 h-3.5 fill-accent text-accent" />
      <Check className="w-2 h-2 text-white absolute" strokeWidth={3} />
    </span>
  );
}
function ProfileHeader({
  user,
  profile,
  isEditing,
  editState,
  setEditState,
  displayAvatar,
  displayCover,
  hasActiveStory = false,
  onAvatarClick,
  isOwnProfile,
  onCoverUpdate,
}: {
  user: typeof users[0];
  profile: ReturnType<typeof generateProfileData>;
  isEditing?: boolean;
  editState?: EditState;
  setEditState?: (s: EditState) => void;
  displayAvatar?: string;
  displayCover?: string;
  hasActiveStory?: boolean;
  onAvatarClick?: () => void;
  isOwnProfile: boolean;
  onCoverUpdate: (url: string) => Promise<void>;
}) {
  const coverRef = useRef<HTMLInputElement>(null);
  const [localCover, setLocalCover] = useState<string | null>(null);
  // Behaviour tracking: a profile visit = open for >= 1 s (no-op unless batch tracking is on).
  useEffect(() => {
    if (isOwnProfile || !user?.id || typeof user.id !== "number") return;
    const t = setTimeout(() => { track({ type: "profile_visit", targetUserId: user.id }); }, 1000);
    return () => clearTimeout(t);
  }, [user?.id, isOwnProfile]);

  const coverSrc = localCover || displayCover || null;
  const avatarSrc = displayAvatar || user.avatar || null;

  const handleCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (isEditing && editState && setEditState) {
      const preview = URL.createObjectURL(file);
      setEditState({ ...editState, coverPhoto: preview });
      try {
        const result = await api.uploadFile(file, user.id, "cover");
        setEditState({ ...editState, coverPhoto: result.url });
      } catch { }
    } else if (isOwnProfile) {
      const preview = URL.createObjectURL(file);
      setLocalCover(preview);
      try {
        const result = await api.uploadFile(file, user.id, "cover");
        await onCoverUpdate(result.url);
        setLocalCover(result.url);
      } catch (err) {
        setLocalCover(null);
        console.error("Failed to update cover:", err);
      }
    }
  };

  return (
    <div className="relative px-4 md:px-8 pt-4">
      <div className="h-48 md:h-64 lg:h-72 w-full overflow-hidden rounded-2xl relative group bg-card">
        {(editState?.coverPhoto || coverSrc) ? (
          <Image src={editState?.coverPhoto || coverSrc || ""} alt="" width={1200} height={400} className="object-cover w-full h-full" priority />
        ) : (
          <div className="w-full h-full bg-card flex items-center justify-center">
            {(!isEditing && !isOwnProfile) && <ImagePlus className="w-8 h-8 text-muted" />}
          </div>
        )}

        {(isEditing || isOwnProfile) && (
          <>
            <input ref={coverRef} type="file" accept="image/*" onChange={handleCoverFile} className="hidden" />
            <div
              onClick={() => coverRef.current?.click()}
              className={`absolute inset-0 flex items-center justify-center transition-all cursor-pointer ${coverSrc || (isEditing && editState?.coverPhoto) ? "bg-black/30 opacity-0 hover:opacity-100" : "bg-black/5"
                }`}
            >
              <div className="flex items-center gap-2 px-5 py-2.5 bg-background rounded-xl text-sm font-semibold text-foreground shadow-xl hover:scale-105 transition-all">
                <Camera className="w-4 h-4" />
                Change Cover
              </div>

              {(isEditing ? editState?.coverPhoto : coverSrc) && (
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (isEditing && setEditState && editState) {
                      setEditState({ ...editState, coverPhoto: "" });
                    } else if (isOwnProfile) {
                      setLocalCover("");
                      await onCoverUpdate("");
                    }
                  }}
                  className="absolute top-4 right-4 flex items-center gap-2 px-3 py-1.5 bg-black/50 hover:bg-black/70 backdrop-blur-md rounded-lg text-xs font-medium text-white transition-all"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove Cover
                </button>
              )}
            </div>
          </>
        )}
      </div>
      <div className="absolute -bottom-16 left-4 md:left-8">
        <div className={`relative w-28 h-28 md:w-32 md:h-32 rounded-full p-[3px] ${hasActiveStory && !isEditing ? "bg-gradient-to-br from-accent to-accent/40" : "bg-background"}`}>
          <div
            className="w-full h-full rounded-full overflow-hidden ring-2 ring-background bg-background relative group cursor-pointer"
            onClick={(e) => {
              if (hasActiveStory && !isEditing) {
                if (onAvatarClick) onAvatarClick();
              } else if (isEditing || isOwnProfile) {
                e.stopPropagation();
                if (onAvatarClick) onAvatarClick();
              } else if (onAvatarClick) {
                e.stopPropagation();
                onAvatarClick();
              }
            }}
          >
            <Avatar
              src={isEditing && editState?.avatar ? editState.avatar : avatarSrc}
              name={user.name}
              alt={user.name}
              size={128}
              className="!w-full !h-full"
            />
            {(isEditing || isOwnProfile) && (
              <div className="absolute inset-0 bg-black/40 items-center justify-center hidden md:flex opacity-0 group-hover:opacity-100 transition-opacity rounded-full">
                <Camera className="w-5 h-5 text-white" />
              </div>
            )}
          </div>

          {(isEditing || isOwnProfile) && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); if (onAvatarClick) onAvatarClick(); }}
              className={`absolute bottom-0 right-0 md:hidden flex items-center justify-center shadow-lg transition-colors z-10 ${avatarSrc || (isEditing && editState?.avatar)
                ? "w-8 h-8 bg-background rounded-full ring-1 ring-black/5"
                : "w-8 h-8 bg-accent-strong rounded-full text-white hover:bg-accent-strong-hover"
                }`}
            >
              {avatarSrc || (isEditing && editState?.avatar) ? (
                <Pencil className="w-4 h-4 text-foreground" />
              ) : (
                <Plus className="w-5 h-5 text-white" />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Edit State Type ───

type ExperienceItem = { id: number; role: string; company: string; logo: string; period: string; description: string };
type EducationItem = { id: number; school: string; degree: string; period: string; logo: string };
type CustomTab = { id: number; title: string; content: string };
type HighlightItem = { id: number; name: string; cover: string; storyCount: number; images: string[]; visibility: "public" | "hidden" };

type EditState = {
  name: string;
  handle: string;
  title: string;
  bio: string;
  location: string;
  country: string;
  district: string;
  city: string;
  pincode: string;
  website: string;
  avatar: string;
  coverPhoto: string;
  experience: ExperienceItem[];
  education: EducationItem[];
  skills: string[];
  interests: string[];
  customTabs: CustomTab[];
  highlights: HighlightItem[];
};

// ─── Handle Availability Check ───

function useHandleCheck(handle: string, originalHandle: string) {
  const [status, setStatus] = useState<"idle" | "checking" | "available" | "taken" | "invalid">("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (handle === originalHandle) { setStatus("idle"); return; }
    if (!handle || handle.length < 3) { setStatus("invalid"); return; }
    if (!/^[a-zA-Z0-9_]+$/.test(handle)) { setStatus("invalid"); return; }

    setStatus("checking");
    if (timerRef.current) clearTimeout(timerRef.current);

    timerRef.current = setTimeout(() => {
      api.checkHandle(handle, originalHandle)
        .then(res => setStatus(res.available ? "available" : "taken"))
        .catch(() => {
          const taken = users.some(u => u.handle.toLowerCase() === handle.toLowerCase() && u.handle !== originalHandle);
          setStatus(taken ? "taken" : "available");
        });
    }, 600);

    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [handle, originalHandle]);

  return status;
}

// ─── Highlights Editor ───

function HighlightsEditor({ editState, setEditState, inputClass, userId }: { editState: EditState; setEditState: (s: EditState) => void; inputClass: string; userId: number }) {
  const coverRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const storyUploadRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [showArchive, setShowArchive] = useState<number | null>(null);

  // The owner's real expired and archived stories
  const [archivedStories, setArchivedStories] = useState<{ id: number; image: string; date: string }[] | null>(null);
  const [uploadingCount, setUploadingCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api.getStories(userId, "past")
      .then((data: any) => {
        if (cancelled) return;
        const stories: any[] = data?.storyUsers?.[0]?.stories ?? [];
        setArchivedStories(stories
          .filter(st => st.imageUrl && !/\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(st.imageUrl)) // the picker shows pictures only
          .map(st => ({ id: st.id, image: st.imageUrl, date: new Date(st.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }) })));
      })
      .catch(() => { if (!cancelled) setArchivedStories([]); });
    return () => { cancelled = true; };
  }, [userId]);

  // Uploads finish later, so they must build on the newest state, not the one
  // from when the file was picked — and do nothing once the editor is closed
  const latestState = useRef(editState);
  latestState.current = editState;
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => { isOpen.current = false; };
  }, []);

  const uploadPictures = async (files: File[]): Promise<string[]> => {
    setUploadingCount(n => n + 1);
    const results = await Promise.allSettled(files.map(file => api.uploadFile(file, userId, "highlights")));
    setUploadingCount(n => n - 1);
    const urls = results.flatMap(r => (r.status === "fulfilled" ? [r.value.url] : []));
    if (urls.length < files.length) showToast("Some pictures could not be uploaded");
    return urls;
  };

  const addHighlight = () => {
    const id = Date.now();
    setEditState({
      ...editState,
      highlights: [...editState.highlights, { id, name: "", cover: "", storyCount: 0, images: [], visibility: "public" as const }],
    });
    setExpandedId(id);
  };

  const removeHighlight = (id: number) => {
    setEditState({
      ...editState,
      highlights: editState.highlights.filter(h => h.id !== id),
    });
    if (expandedId === id) setExpandedId(null);
  };

  const updateHighlight = (id: number, updates: Partial<HighlightItem>) => {
    const current = latestState.current;
    const next = {
      ...current,
      highlights: current.highlights.map(h => h.id === id ? { ...h, ...updates } : h),
    };
    latestState.current = next;
    setEditState(next);
  };

  const handleCoverFile = async (id: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same file again
    if (!file) return;
    const [url] = await uploadPictures([file]);
    if (url && isOpen.current) updateHighlight(id, { cover: url });
  };

  const handleStoryUpload = async (hlId: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    const urls = await uploadPictures(files);
    const hl = latestState.current.highlights.find(h => h.id === hlId);
    if (!hl || !urls.length || !isOpen.current) return;
    const updatedImages = [...hl.images, ...urls];
    updateHighlight(hlId, { images: updatedImages, storyCount: updatedImages.length, cover: hl.cover || updatedImages[0] });
  };

  const addFromArchive = (hlId: number, archiveImage: string) => {
    const hl = editState.highlights.find(h => h.id === hlId);
    if (!hl) return;
    if (hl.images.includes(archiveImage)) return; // already added
    const updatedImages = [...hl.images, archiveImage];
    updateHighlight(hlId, { images: updatedImages, storyCount: updatedImages.length, cover: hl.cover || updatedImages[0] });
  };

  const removeStoryImage = (hlId: number, imgIndex: number) => {
    const hl = editState.highlights.find(h => h.id === hlId);
    if (!hl) return;
    const updatedImages = hl.images.filter((_img: string, i: number) => i !== imgIndex);
    const newCover = hl.cover === hl.images[imgIndex] ? (updatedImages[0] || "") : hl.cover;
    updateHighlight(hlId, { images: updatedImages, storyCount: updatedImages.length, cover: newCover });
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Circle className="w-4 h-4 text-muted" />
          <span className="text-sm font-semibold text-foreground">Story Highlights</span>
        </div>
        <button onClick={addHighlight} className="flex items-center gap-1 text-xs text-accent font-medium hover:underline">
          <Plus className="w-3.5 h-3.5" /> Add
        </button>
      </div>
      <p className="text-xs text-muted mb-4">Highlights appear on your profile below your bio. Add archived stories or upload new images.</p>

      {editState.highlights.length > 0 ? (
        <div className="space-y-3">
          {editState.highlights.map((hl) => {
            const isExpanded = expandedId === hl.id;
            const isArchiveOpen = showArchive === hl.id;
            return (
              <div key={hl.id} className="rounded-xl bg-surface-raised border border-border overflow-hidden">
                {/* Header row */}
                <div className="flex items-center gap-3 p-3">
                  <input ref={el => { coverRefs.current[hl.id] = el; }} type="file" accept="image/*" onChange={e => handleCoverFile(hl.id, e)} className="hidden" />
                  <button onClick={() => coverRefs.current[hl.id]?.click()} className="w-12 h-12 rounded-full overflow-hidden ring-1 ring-border relative group flex-shrink-0">
                    {hl.cover ? (
                      <Image src={hl.cover} alt={hl.name || "Highlight"} width={48} height={48} className="object-cover w-full h-full" />
                    ) : (
                      <div className="w-full h-full bg-subtle flex items-center justify-center"><Plus className="w-4 h-4 text-muted" /></div>
                    )}
                    <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded-full">
                      <Camera className="w-3.5 h-3.5 text-white" />
                    </div>
                  </button>
                  <div className="flex-1 min-w-0">
                    <input value={hl.name} onChange={e => updateHighlight(hl.id, { name: e.target.value })} className={inputClass} placeholder="Highlight name" />
                    {hl.visibility === "hidden" && (
                      <span className="text-[10px] text-muted mt-0.5 block">Only visible to you</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => updateHighlight(hl.id, { visibility: hl.visibility === "hidden" ? "public" : "hidden" })}
                      className="p-1.5 hover:bg-background rounded-lg transition-colors"
                      title={hl.visibility === "hidden" ? "Hidden — only you can see this" : "Public — visible to everyone"}
                    >
                      {hl.visibility === "hidden"
                        ? <EyeOff className="w-3.5 h-3.5 text-muted" />
                        : <Eye className="w-3.5 h-3.5 text-muted" />}
                    </button>
                    <button onClick={() => setExpandedId(isExpanded ? null : hl.id)} className="p-1.5 hover:bg-background rounded-lg transition-colors" title="Manage stories">
                      <ChevronRight className={`w-4 h-4 text-muted transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                    </button>
                    <button onClick={() => removeHighlight(hl.id)} className="p-1.5 hover:bg-background rounded-lg transition-colors">
                      <Trash2 className="w-3.5 h-3.5 text-muted hover:text-accent" />
                    </button>
                  </div>
                </div>

                {/* Expanded: story images + actions */}
                {isExpanded && (
                  <div className="px-3 pb-3 border-t border-border">
                    <div className="flex items-center justify-between pt-3 mb-2">
                      <span className="text-[10px] text-muted uppercase tracking-wider">{hl.images.length} {hl.images.length === 1 ? "story" : "stories"}</span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setShowArchive(isArchiveOpen ? null : hl.id)}
                          className={`text-[11px] font-medium px-2.5 py-1 rounded-full transition-colors ${isArchiveOpen ? "bg-accent-strong text-white" : "bg-background border border-border text-muted-strong hover:bg-subtle"}`}
                        >
                          From archive
                        </button>
                        <input ref={el => { storyUploadRefs.current[hl.id] = el; }} type="file" accept="image/*" multiple onChange={e => handleStoryUpload(hl.id, e)} className="hidden" />
                        <button
                          onClick={() => storyUploadRefs.current[hl.id]?.click()}
                          className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-background border border-border text-muted-strong hover:bg-subtle transition-colors"
                        >
                          Upload
                        </button>
                      </div>
                    </div>

                    {/* Current stories grid */}
                    {hl.images.length > 0 && (
                      <div className="grid grid-cols-5 gap-1.5 mb-2">
                        {hl.images.map((img, i) => (
                          <div key={i} className="relative aspect-[9/16] rounded-lg overflow-hidden group">
                            <Image src={img} alt="" width={80} height={142} className="object-cover w-full h-full" />
                            <button
                              onClick={() => removeStoryImage(hl.id, i)}
                              className="absolute top-1 right-1 w-5 h-5 bg-black/50 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <X className="w-3 h-3 text-white" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {uploadingCount > 0 && (
                      <p className="text-xs text-muted text-center py-2">Uploading… save after it finishes.</p>
                    )}

                    {hl.images.length === 0 && !isArchiveOpen && (
                      <p className="text-xs text-muted text-center py-3">No stories yet. Add from archive or upload images.</p>
                    )}

                    {/* Archive picker */}
                    {isArchiveOpen && (
                      <div className="rounded-lg border border-border bg-background p-2 mt-1">
                        <p className="text-[10px] text-muted mb-2">
                          {archivedStories === null ? "Loading your past stories…" : archivedStories.length === 0 ? "No past stories yet" : "Select from your past stories"}
                        </p>
                        <div className="grid grid-cols-5 gap-1.5 max-h-48 overflow-y-auto">
                          {(archivedStories ?? []).map(story => {
                            const isAdded = hl.images.includes(story.image);
                            return (
                              <button
                                key={story.id}
                                onClick={() => !isAdded && addFromArchive(hl.id, story.image)}
                                className={`relative aspect-[9/16] rounded-lg overflow-hidden ${isAdded ? "opacity-40 cursor-not-allowed" : "hover:ring-2 hover:ring-accent cursor-pointer"}`}
                              >
                                <Image src={story.image} alt="" width={80} height={142} className="object-cover w-full h-full" />
                                {isAdded && (
                                  <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                                    <Check className="w-4 h-4 text-white" />
                                  </div>
                                )}
                                <span className="absolute bottom-0.5 left-0.5 text-[11px] text-white bg-black/40 px-1 rounded">{story.date}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-muted text-center py-4">No highlights yet</p>
      )}
    </div>
  );
}

// Custom Dropdown Component
function CustomDropdown({
  value,
  onChange,
  options,
  placeholder,
  error,
  disabled = false,
  isSearchable = false
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder: string;
  error?: string;
  disabled?: boolean;
  isSearchable?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const selectedOption = options.find(opt => opt.value === value);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredOptions = isSearchable
    ? options.filter(opt => opt.label.toLowerCase().includes(searchQuery.toLowerCase()))
    : options;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => {
          if (!disabled) {
            setIsOpen(!isOpen);
            setSearchQuery("");
          }
        }}
        disabled={disabled}
        className={`w-full px-3 py-2 bg-surface-raised rounded-lg border text-sm outline-none transition-all flex items-center justify-between ${error ? "border-accent" : "border-border focus:border-accent/40 focus:bg-background"
          } ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
      >
        <span className={selectedOption ? "text-foreground" : "text-muted"} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "85%" }}>
          {selectedOption?.label || placeholder}
        </span>
        <ChevronDown className={`w-4 h-4 text-muted transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && !disabled && (
        <div className="absolute z-50 w-full mt-1 bg-background border border-border rounded-lg shadow-lg">
          {isSearchable && (
            <div className="p-2 border-b border-border sticky top-0 bg-background z-10">
              <div className="relative">
                <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search..."
                  className="w-full pl-9 pr-3 py-1.5 text-sm rounded-md bg-surface-raised border border-border outline-none focus:border-[#a3a3a3]"
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            </div>
          )}
          <div className="max-h-60 overflow-y-auto">
            {filteredOptions.length > 0 ? (
              filteredOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    onChange(option.value);
                    setIsOpen(false);
                    setSearchQuery("");
                  }}
                  className={`w-full px-3 py-2 text-left text-sm hover:bg-surface-raised transition-colors ${option.value === value ? "bg-accent/10 text-accent font-medium" : "text-foreground"
                    }`}
                >
                  {option.label}
                </button>
              ))
            ) : (
              <div className="px-3 py-4 text-center text-sm text-muted">
                No results found
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Inline Edit Section ───

function EditProfileInline({
  user,
  profile,
  editState,
  setEditState,
  onSave,
  onCancel,
}: {
  user: typeof users[0];
  profile: ReturnType<typeof generateProfileData>;
  editState: EditState;
  setEditState: (s: EditState) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const handleStatus = useHandleCheck(editState.handle, user.handle);
  const canSave = handleStatus !== "taken" && handleStatus !== "invalid" && handleStatus !== "checking";
  const [newSkill, setNewSkill] = useState("");
  const [newInterest, setNewInterest] = useState("");

  const inputClass = "w-full px-3 py-2 bg-surface-raised rounded-lg text-sm outline-none border border-border focus:border-accent/40 focus:bg-background transition-colors text-foreground placeholder:text-muted";

  const updateExp = (index: number, field: string, value: string) => {
    const updated = [...editState.experience];
    updated[index] = { ...updated[index], [field]: value };
    setEditState({ ...editState, experience: updated });
  };

  const updateEdu = (index: number, field: string, value: string) => {
    const updated = [...editState.education];
    updated[index] = { ...updated[index], [field]: value };
    setEditState({ ...editState, education: updated });
  };

  const addSkill = () => {
    const v = newSkill.trim();
    if (v && !editState.skills.includes(v)) {
      setEditState({ ...editState, skills: [...editState.skills, v] });
      setNewSkill("");
    }
  };

  const addInterest = () => {
    const v = newInterest.trim();
    if (v && !editState.interests.includes(v)) {
      setEditState({ ...editState, interests: [...editState.interests, v] });
      setNewInterest("");
    }
  };

  const updateCustomTab = (id: number, field: "title" | "content", value: string) => {
    setEditState({
      ...editState,
      customTabs: editState.customTabs.map(t => t.id === id ? { ...t, [field]: value } : t),
    });
  };

  return (
    <div className="px-4 md:px-8 pt-20 pb-6">
      {/* ── Header Fields ── */}
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-muted mb-1.5 block">Name</label>
            <input
              value={editState.name}
              onChange={e => setEditState({ ...editState, name: e.target.value })}
              className={inputClass}
              placeholder="Your name"
            />
          </div>
          <div>
            <label className="text-xs text-muted mb-1.5 block">Username</label>
            <div className="relative">
              <div className="absolute left-3 top-1/2 -translate-y-1/2 text-muted">
                <AtSign className="w-3.5 h-3.5" />
              </div>
              <input
                value={editState.handle}
                onChange={e => setEditState({ ...editState, handle: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })}
                className={`${inputClass} pl-8 pr-9 ${handleStatus === "taken" || handleStatus === "invalid" ? "border-accent/50 bg-accent/5" :
                  handleStatus === "available" ? "border-green-400/50 bg-green-50/30" : ""
                  }`}
                placeholder="username"
              />
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                {handleStatus === "checking" && <Loader2 className="w-3.5 h-3.5 text-muted animate-spin" />}
                {handleStatus === "available" && <Check className="w-3.5 h-3.5 text-green-500" />}
                {(handleStatus === "taken" || handleStatus === "invalid") && <X className="w-3.5 h-3.5 text-accent" />}
              </div>
            </div>
            {handleStatus === "taken" && <p className="text-[10px] text-accent mt-1">This username is already taken</p>}
            {handleStatus === "invalid" && editState.handle.length > 0 && <p className="text-[10px] text-accent mt-1">Min 3 characters, letters, numbers, underscores only</p>}
            {handleStatus === "available" && <p className="text-[10px] text-green-600 mt-1">Username available</p>}
          </div>
        </div>

        <div>
          <label className="text-xs text-muted mb-1.5 block">Title</label>
          <input value={editState.title} onChange={e => setEditState({ ...editState, title: e.target.value })} className={inputClass} placeholder="What you do" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-muted mb-1.5 block">Country</label>
            <CustomDropdown
              value={editState.country}
              onChange={val => setEditState({ ...editState, country: val, district: "", city: "" })}
              options={Country.getAllCountries().map(c => ({ value: c.isoCode, label: c.name }))}
              placeholder="Select Country"
              isSearchable
            />
          </div>
          <div>
            <label className="text-xs text-muted mb-1.5 block">District/State</label>
            <CustomDropdown
              value={editState.district}
              onChange={val => setEditState({ ...editState, district: val, city: "" })}
              options={editState.country ? State.getStatesOfCountry(editState.country).map(s => ({ value: s.name, label: s.name })) : []}
              placeholder={editState.country ? "Select State" : "Select Country first"}
              disabled={!editState.country}
              isSearchable
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-muted mb-1.5 block">City</label>
            {(() => {
              const selectedStateCode = editState.country && editState.district
                ? State.getStatesOfCountry(editState.country).find(s => s.name === editState.district)?.isoCode
                : "";
              return (
                <CustomDropdown
                  value={editState.city}
                  onChange={val => setEditState({ ...editState, city: val })}
                  options={(editState.country && selectedStateCode) ? City.getCitiesOfState(editState.country, selectedStateCode).map(c => ({ value: c.name, label: c.name })) : []}
                  placeholder={selectedStateCode ? "Select City" : "Select State first"}
                  disabled={!selectedStateCode}
                  isSearchable
                />
              );
            })()}
          </div>
          <div>
            <label className="text-xs text-muted mb-1.5 block">Pincode</label>
            <input value={editState.pincode} onChange={e => setEditState({ ...editState, pincode: e.target.value })} className={inputClass} placeholder="Pincode" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-muted mb-1.5 block">Website</label>
            <input value={editState.website} onChange={e => setEditState({ ...editState, website: e.target.value })} className={inputClass} placeholder="yoursite.com" />
          </div>
          <div>
            <label className="text-xs text-muted mb-1.5 block">Legacy Location (Optional)</label>
            <input value={editState.location} onChange={e => setEditState({ ...editState, location: e.target.value })} className={inputClass} placeholder="City, Country" />
          </div>
        </div>
      </div>

      {/* Stats row */}
      <div className="flex items-center gap-4 md:gap-6 mt-6 mb-6">
        <div className="text-center">
          <span className="text-lg md:text-xl font-bold text-foreground">{profile.followers}</span>
          <p className="text-xs md:text-sm text-muted">Followers</p>
        </div>
        <div className="w-px h-10 bg-border" />
        <div className="text-center">
          <span className="text-lg md:text-xl font-bold text-foreground">{profile.following}</span>
          <p className="text-xs md:text-sm text-muted">Following</p>
        </div>
        <div className="w-px h-10 bg-border" />
        <div className="text-center">
          <span className="text-lg md:text-xl font-bold text-foreground">{profile.postsCount}</span>
          <p className="text-xs md:text-sm text-muted">Posts</p>
        </div>
      </div>

      <div className="h-px bg-border mb-6" />

      {/* ── About / Bio ── */}
      <div className="space-y-6">
        <div>
          <label className="text-xs text-muted mb-1.5 block">About</label>
          <textarea
            value={editState.bio}
            onChange={e => setEditState({ ...editState, bio: e.target.value })}
            rows={4}
            className={`${inputClass} resize-none`}
            placeholder="Tell people about yourself"
          />
        </div>

        {/* ── Story Highlights ── */}
        <HighlightsEditor editState={editState} setEditState={setEditState} inputClass={inputClass} userId={user.id} />

        {/* ── Experience ── */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-muted" />
              <span className="text-sm font-semibold text-foreground">Experience</span>
            </div>
            <button
              onClick={() => setEditState({
                ...editState,
                experience: [...editState.experience, { id: Date.now(), role: "", company: "", logo: "", period: "", description: "" }],
              })}
              className="flex items-center gap-1 text-xs text-accent font-medium hover:underline"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          <div className="space-y-3">
            {editState.experience.map((exp, i) => (
              <div key={exp.id} className="p-4 rounded-xl bg-surface-raised border border-border space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-muted uppercase tracking-wider">Position {i + 1}</span>
                  <button onClick={() => setEditState({ ...editState, experience: editState.experience.filter((_, j) => j !== i) })} className="p-1 hover:bg-background rounded transition-colors">
                    <Trash2 className="w-3.5 h-3.5 text-muted hover:text-accent" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-muted mb-1 block">Role</label>
                    <input value={exp.role} onChange={e => updateExp(i, "role", e.target.value)} className={inputClass} placeholder="e.g. Software Engineer" />
                  </div>
                  <div>
                    <label className="text-xs text-muted mb-1 block">Company</label>
                    <input value={exp.company} onChange={e => updateExp(i, "company", e.target.value)} className={inputClass} placeholder="e.g. Google" />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-muted mb-1 block">Period</label>
                  <input value={exp.period} onChange={e => updateExp(i, "period", e.target.value)} className={inputClass} placeholder="e.g. 2021 – Present" />
                </div>
                <div>
                  <label className="text-xs text-muted mb-1 block">Description</label>
                  <textarea value={exp.description} onChange={e => updateExp(i, "description", e.target.value)} rows={2} className={`${inputClass} resize-none`} placeholder="What did you do?" />
                </div>
              </div>
            ))}
            {editState.experience.length === 0 && <p className="text-xs text-muted text-center py-4">No experience added yet</p>}
          </div>
        </div>

        {/* ── Education ── */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-muted" />
              <span className="text-sm font-semibold text-foreground">Education</span>
            </div>
            <button
              onClick={() => setEditState({
                ...editState,
                education: [...editState.education, { id: Date.now(), school: "", degree: "", period: "", logo: "" }],
              })}
              className="flex items-center gap-1 text-xs text-accent font-medium hover:underline"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
          <div className="space-y-3">
            {editState.education.map((edu, i) => (
              <div key={edu.id} className="p-4 rounded-xl bg-surface-raised border border-border space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-muted uppercase tracking-wider">Education {i + 1}</span>
                  <button onClick={() => setEditState({ ...editState, education: editState.education.filter((_, j) => j !== i) })} className="p-1 hover:bg-background rounded transition-colors">
                    <Trash2 className="w-3.5 h-3.5 text-muted hover:text-accent" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-muted mb-1 block">School</label>
                    <input value={edu.school} onChange={e => updateEdu(i, "school", e.target.value)} className={inputClass} placeholder="e.g. Stanford University" />
                  </div>
                  <div>
                    <label className="text-xs text-muted mb-1 block">Degree</label>
                    <input value={edu.degree} onChange={e => updateEdu(i, "degree", e.target.value)} className={inputClass} placeholder="e.g. M.S. Computer Science" />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-muted mb-1 block">Period</label>
                  <input value={edu.period} onChange={e => updateEdu(i, "period", e.target.value)} className={inputClass} placeholder="e.g. 2015 – 2017" />
                </div>
              </div>
            ))}
            {editState.education.length === 0 && <p className="text-xs text-muted text-center py-4">No education added yet</p>}
          </div>
        </div>

        {/* ── Skills ── */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Zap className="w-4 h-4 text-muted" />
            <span className="text-sm font-semibold text-foreground">Skills</span>
          </div>
          <div className="flex flex-wrap gap-2 mb-3">
            {editState.skills.map(skill => (
              <span key={skill} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-card text-xs text-muted-strong border border-border">
                {skill}
                <button onClick={() => setEditState({ ...editState, skills: editState.skills.filter(s => s !== skill) })} className="text-muted hover:text-accent transition-colors">
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={newSkill}
              onChange={e => setNewSkill(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addSkill(); } }}
              placeholder="Add a skill..."
              className={`${inputClass} flex-1`}
            />
            <button onClick={addSkill} className="px-3.5 py-2 bg-card text-muted-strong text-xs font-medium rounded-lg border border-border hover:bg-card-hover transition-colors flex-shrink-0">Add</button>
          </div>
        </div>

        {/* ── Interests ── */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Heart className="w-4 h-4 text-muted" />
            <span className="text-sm font-semibold text-foreground">Interests</span>
          </div>
          <div className="flex flex-wrap gap-2 mb-3">
            {editState.interests.map(interest => (
              <span key={interest} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-accent bg-accent/5 border border-accent/15">
                {interest}
                <button onClick={() => setEditState({ ...editState, interests: editState.interests.filter(i => i !== interest) })} className="text-accent/50 hover:text-accent transition-colors">
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={newInterest}
              onChange={e => setNewInterest(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addInterest(); } }}
              placeholder="Add an interest..."
              className={`${inputClass} flex-1`}
            />
            <button onClick={addInterest} className="px-3.5 py-2 bg-card text-muted-strong text-xs font-medium rounded-lg border border-border hover:bg-card-hover transition-colors flex-shrink-0">Add</button>
          </div>
        </div>

        <div className="h-px bg-border" />

        {/* ── Custom Tabs ── */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold text-foreground">Custom Profile Sections</span>
            <button
              onClick={() => setEditState({
                ...editState,
                customTabs: [...editState.customTabs, { id: Date.now(), title: "", content: "" }],
              })}
              className="flex items-center gap-1 text-xs text-accent font-medium hover:underline"
            >
              <Plus className="w-3.5 h-3.5" /> Add Section
            </button>
          </div>
          <p className="text-xs text-muted mb-4">Add custom tabs to your profile. Each section becomes a new tab visible to visitors.</p>
          <div className="space-y-3">
            {editState.customTabs.map(tab => (
              <div key={tab.id} className="p-4 rounded-xl bg-surface-raised border border-border space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-muted uppercase tracking-wider">Tab Section</span>
                  <button onClick={() => setEditState({ ...editState, customTabs: editState.customTabs.filter(t => t.id !== tab.id) })} className="p-1 hover:bg-background rounded transition-colors">
                    <Trash2 className="w-3.5 h-3.5 text-muted hover:text-accent" />
                  </button>
                </div>
                <div>
                  <label className="text-xs text-muted mb-1 block">Tab Name</label>
                  <input
                    value={tab.title}
                    onChange={e => updateCustomTab(tab.id, "title", e.target.value)}
                    className={inputClass}
                    placeholder="e.g. Projects, Portfolio, Investments"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted mb-1 block">Content</label>
                  <textarea
                    value={tab.content}
                    onChange={e => updateCustomTab(tab.id, "content", e.target.value)}
                    rows={5}
                    className={`${inputClass} resize-none`}
                    placeholder="Write the content for this section..."
                  />
                </div>
              </div>
            ))}
            {editState.customTabs.length === 0 && <p className="text-xs text-muted text-center py-4">No custom sections yet</p>}
          </div>
        </div>
      </div>

      {/* ── Save / Cancel ── */}
      <div className="flex items-center gap-2 pt-6 sticky bottom-0 bg-background pb-4 border-t border-border mt-6 -mx-4 md:-mx-8 px-4 md:px-8">
        <button
          onClick={onSave}
          disabled={!canSave}
          className={`px-5 py-2 text-sm font-medium rounded-full transition-all ${canSave
            ? "bg-accent-strong text-white hover:bg-accent-strong-hover active:scale-95"
            : "bg-border text-muted cursor-not-allowed"
            }`}
        >
          Save Changes
        </button>
        <button
          onClick={onCancel}
          className="px-5 py-2 text-sm font-medium rounded-full border border-border text-muted-strong hover:bg-card transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// ─── Followers/Following Modal ───

function FollowersModal({ userId, type, onClose }: { userId: number; type: "followers" | "following"; onClose: () => void }) {
  const pathname = usePathname();
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { following, toggleFollow } = useContext(FollowingContext);
  const { currentUserId, userRole } = useContext(AuthContext);
  const isCircleViewer = userRole === "CIRCLE" || userRole === "ADMIN";

  useEffect(() => {
    setLoading(true);
    api.getFollowerList(userId, type)
      .then(setList)
      .catch(() => { })
      .finally(() => setLoading(false));
  }, [userId, type]);

  useEffect(() => { document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = "unset"; }; }, []);

  // Separate circle and non-circle users
  const circleUsers = list.filter(p => p.role === "CIRCLE" || p.role === "ADMIN" || p.role === "AUTHOR");
  const nonCircleUsers = list.filter(p => p.role === "NORMAL");

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-md max-h-[80vh] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-subtle">
          <div>
            <span className="text-base font-semibold text-foreground capitalize">{type}</span>
            {!loading && <span className="text-xs text-muted ml-2">{list.length}</span>}
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-card rounded-lg"><X className="w-5 h-5 text-muted" /></button>
        </div>
        <div className="overflow-y-auto max-h-[65vh]">
          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="w-5 h-5 animate-spin text-muted" /></div>
          ) : list.length === 0 ? (
            <div className="text-center py-12"><p className="text-sm text-muted">No {type} yet</p></div>
          ) : (
            <>
              {/* Circle users — shown with full profiles */}
              {circleUsers.map(person => {
                const isFollowingPerson = following.has(Number(person.id));
                const isSelf = person.id === currentUserId;
                return (
                  <div key={person.id} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-raised transition-colors">
                    <Link href={`/${person.handle}?from=${encodeURIComponent(pathname)}`} onClick={onClose} className="flex-shrink-0">
                      <Avatar src={person.avatar} name={person.name} alt={person.name} size={44} className="ring-1 ring-border" />
                    </Link>
                    <Link href={`/${person.handle}?from=${encodeURIComponent(pathname)}`} onClick={onClose} className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-medium text-foreground truncate">{person.name}</span>
                        {person.verified && <VerifiedBadge className="scale-75" />}
                        <span className="px-1.5 py-0.5 bg-accent/10 text-accent text-[11px] font-semibold rounded flex-shrink-0">Circle</span>
                      </div>
                      <span className="text-xs text-muted truncate block">{person.title}</span>
                    </Link>
                    {!isSelf && (
                      <button
                        onClick={() => toggleFollow(person.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-full flex-shrink-0 transition-all ${isFollowingPerson
                          ? "bg-card text-foreground border border-border hover:bg-card-hover"
                          : "bg-accent-strong text-white hover:bg-accent-strong-hover"
                          }`}
                      >
                        {isFollowingPerson ? "Following" : "Follow"}
                      </button>
                    )}
                  </div>
                );
              })}

              {/* Non-circle users — shown as aggregate count */}
              {nonCircleUsers.length > 0 && (
                <div className="flex items-center gap-3 px-5 py-3 border-t border-subtle">
                  <div className="w-11 h-11 rounded-full bg-card flex items-center justify-center flex-shrink-0">
                    <Users className="w-5 h-5 text-muted" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-sm font-medium text-foreground">{nonCircleUsers.length} {nonCircleUsers.length === 1 ? "user" : "users"}</span>
                    <span className="text-xs text-muted block">Non-Circle {type}</span>
                  </div>
                </div>
              )}

              {/* If no circle users but has non-circle */}
              {circleUsers.length === 0 && nonCircleUsers.length > 0 && (
                <p className="text-xs text-muted text-center pb-3">Circle member profiles are visible to Circle users</p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function UserInfoSection({
  user,
  profile,
  isFollowing,
  onFollow,
  isOwnProfile,
  onEditProfile,
  displayName,
  displayTitle,
  displayLocation,
  displayWebsite,
  isCustomDomain = false,
  onShowFollowers,
  realStats,
}: {
  user: typeof users[0];
  profile: ReturnType<typeof generateProfileData>;
  isFollowing: boolean;
  onFollow: () => void;
  isOwnProfile: boolean;
  onEditProfile: () => void;
  displayName: string;
  displayTitle: string;
  displayLocation: string;
  displayWebsite: string;
  isCustomDomain?: boolean;
  onShowFollowers?: (type: "followers" | "following") => void;
  realStats?: { followers: number; following: number; posts: number } | null;
}) {
  const isCircleUser = user.role === "CIRCLE" || user.role === "ADMIN" || user.role === "AUTHOR";
  const { currentUserId, isSignedIn, userRole } = useContext(AuthContext);
  const isCircleViewer = userRole === "CIRCLE" || userRole === "ADMIN";
  const router = useRouter();
  const formatStat = (num: number | string) => {
    const n = typeof num === 'string' ? parseInt(num.replace(/,/g, ''), 10) : num;
    if (isNaN(n)) return num;
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'm';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return n.toString();
  };

  const isRealOrCircle = isCircleUser || !users.some(u => u.id === user.id);
  const statsFollowers = realStats ? formatStat(realStats.followers) : (isRealOrCircle ? "0" : profile.followers);
  const statsFollowing = realStats ? formatStat(realStats.following) : (isRealOrCircle ? "0" : profile.following);
  const statsPosts = realStats ? formatStat(realStats.posts) : (isRealOrCircle ? "0" : profile.postsCount);
  const [showMenu, setShowMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [showSharePopup, setShowSharePopup] = useState(false);
  const [showReport, setShowReport] = useState(false);
  // Set when "Also block" went through in the report dialog: closing it then leaves the profile, like Block does.
  const blockedByReport = useRef(false);

  // Close menu on outside click
  useEffect(() => {
    if (!showMenu) return;
    const close = () => setShowMenu(false);
    setTimeout(() => document.addEventListener("click", close), 0);
    return () => document.removeEventListener("click", close);
  }, [showMenu]);

  // Close share popup on outside click
  useEffect(() => {
    if (!showSharePopup) return;
    const close = () => setShowSharePopup(false);
    setTimeout(() => document.addEventListener("click", close), 0);
    return () => document.removeEventListener("click", close);
  }, [showSharePopup]);

  const copyProfileLink = async () => {
    setShowMenu(false);
    const success = await copyToClipboard(`${window.location.origin}/${user.handle}`);
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      showToast("Profile link copied");
    } else {
      showToast("Couldn't copy link");
    }
  };

  const getProfileUrl = () => `${window.location.origin}/${user.handle}`;
  const shareText = `Check out ${displayName}'s profile on Albiz - ${displayTitle}`;

  const shareToWhatsApp = () => {
    const url = `https://wa.me/?text=${encodeURIComponent(shareText + ' ' + getProfileUrl())}`;
    window.open(url, '_blank');
    setShowSharePopup(false);
  };

  const shareToTwitter = () => {
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(getProfileUrl())}`;
    window.open(url, '_blank');
    setShowSharePopup(false);
  };

  const shareToFacebook = () => {
    const url = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(getProfileUrl())}`;
    window.open(url, '_blank');
    setShowSharePopup(false);
  };

  const shareToLinkedIn = () => {
    const url = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(getProfileUrl())}`;
    window.open(url, '_blank');
    setShowSharePopup(false);
  };

  const copyLink = async () => {
    setShowSharePopup(false);
    const success = await copyToClipboard(getProfileUrl());
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      showToast("Profile link copied");
    } else {
      showToast("Couldn't copy link");
    }
  };

  return (
    <>
      <div className="px-4 md:px-8 pt-20 pb-4">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl md:text-2xl font-bold text-foreground">{displayName}</h1>
              {user.verified && <VerifiedBadge className="scale-125" />}
              {user.role === "CIRCLE" && (
                <span className="px-2 py-0.5 bg-accent-strong text-white text-xs font-medium rounded-full">Circle</span>
              )}
            </div>
            <p className="text-sm md:text-base text-muted mt-1">{displayTitle}</p>
            {isCircleUser && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs md:text-sm text-muted">
                {displayLocation && <span className="flex items-center gap-1 whitespace-nowrap"><MapPin className="w-4 h-4 flex-shrink-0" />{displayLocation}</span>}
                {displayWebsite && (
                  <a
                    href={displayWebsite.startsWith("http") ? displayWebsite : `https://${displayWebsite}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 whitespace-nowrap hover:text-accent hover:underline transition-colors"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Globe className="w-4 h-4 flex-shrink-0" />
                    {displayWebsite}
                  </a>
                )}
                <span className="flex items-center gap-1 whitespace-nowrap"><Calendar className="w-4 h-4 flex-shrink-0" />Joined on {user?.createdAt ? new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: getUserTimezone() }).format(new Date(user.createdAt)) : profile.joinedDate.replace(/^Joined\s+/i, "")}</span>
              </div>
            )}
          </div>
          {!isCustomDomain && (
            <div className="flex items-center gap-1.5 md:gap-2 flex-shrink-0 self-end md:self-auto mt-2 md:mt-0">
              {isCircleUser && (
                <>
                  {isOwnProfile ? (
                    <button
                      onClick={onEditProfile}
                      className="px-3 py-1 md:px-5 md:py-2 text-xs md:text-sm font-medium rounded-full bg-accent-strong text-white hover:bg-accent-strong-hover transition-all active:scale-95 flex items-center gap-1.5"
                    >
                      <Pencil className="w-3 h-3 md:w-3.5 md:h-3.5" />
                      Edit
                    </button>
                  ) : (
                    <button
                      onClick={onFollow}
                      className={`px-3 py-1 md:px-5 md:py-2 text-xs md:text-sm font-medium rounded-full transition-all duration-200 ${isFollowing
                        ? "bg-card text-foreground border border-border hover:bg-card-hover"
                        : "bg-accent-strong text-white hover:bg-accent-strong-hover"
                        } active:scale-95`}
                    >
                      {isFollowing ? "Following" : "Follow"}
                    </button>
                  )}
                  <div className="relative">
                    <button onClick={() => setShowMenu(!showMenu)} className="p-1.5 md:p-2 border border-border rounded-full hover:bg-card transition-colors">
                      <MoreVertical className="w-4 h-4 md:w-5 md:h-5 text-muted-strong" />
                    </button>
                    {showMenu && (
                      <div className="absolute right-0 top-12 bg-background rounded-xl shadow-lg border border-border py-1 z-20 min-w-[210px] whitespace-nowrap" onClick={e => e.stopPropagation()}>
                        <button onClick={copyProfileLink} className="w-full text-left px-4 py-2.5 text-sm text-foreground hover:bg-surface-raised flex items-center gap-2">
                          {copied ? <Check className="w-4 h-4 text-[#22c55e]" /> : <ExternalLink className="w-4 h-4 text-muted" />}
                          {copied ? "Copied" : "Copy link to profile"}
                        </button>
                        <button onClick={() => { setShowMenu(false); setShowSharePopup(true); }} className="w-full text-left px-4 py-2.5 text-sm text-foreground hover:bg-surface-raised flex items-center gap-2">
                          <Share2 className="w-4 h-4 text-muted" />
                          Share to social media
                        </button>
                        {!isOwnProfile && isSignedIn && (
                          <>
                            {isCircleViewer && (
                              <Link href={`/messages?user=${user.id}`} onClick={() => setShowMenu(false)} className="w-full text-left px-4 py-2.5 text-sm text-foreground hover:bg-surface-raised flex items-center gap-2">
                                <Mail className="w-4 h-4 text-muted" /> Send message
                              </Link>
                            )}
                            <button
                              onClick={async () => {
                                setShowMenu(false);
                                if (blocking) return;
                                setBlocking(true);
                                try {
                                  await api.blockUser(currentUserId, user.id);
                                  router.push("/");
                                } catch { }
                                setBlocking(false);
                              }}
                              disabled={blocking}
                              className="w-full text-left px-4 py-2.5 text-sm text-accent hover:bg-surface-raised flex items-center gap-2 disabled:opacity-50"
                            >
                              <Shield className="w-4 h-4" /> {blocking ? "Blocking..." : "Block"}
                            </button>
                            <button
                              onClick={() => { setShowMenu(false); blockedByReport.current = false; setShowReport(true); }}
                              className="w-full text-left px-4 py-2.5 text-sm text-accent hover:bg-surface-raised flex items-center gap-2"
                            >
                              <Flag className="w-4 h-4" /> Report
                            </button>
                          </>
                        )}
                        {isOwnProfile && (
                          <Link href="/settings" onClick={() => setShowMenu(false)} className="w-full text-left px-4 py-2.5 text-sm text-foreground hover:bg-surface-raised flex items-center gap-2">
                            <ExternalLink className="w-4 h-4 text-muted" /> Settings
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}

            </div>
          )}
        </div>
        {isCircleUser && (
          <div className="flex items-center gap-4 md:gap-6 mt-6">
            <button onClick={() => onShowFollowers?.("followers")} className="text-center hover:opacity-70 transition-opacity">
              <span className="text-lg md:text-xl font-bold text-foreground">{statsFollowers}</span>
              <p className="text-xs md:text-sm text-muted">Followers</p>
            </button>
            <div className="w-px h-10 bg-border" />
            <button onClick={() => onShowFollowers?.("following")} className="text-center hover:opacity-70 transition-opacity">
              <span className="text-lg md:text-xl font-bold text-foreground">{statsFollowing}</span>
              <p className="text-xs md:text-sm text-muted">Following</p>
            </button>
            <div className="w-px h-10 bg-border" />
            <div className="text-center">
              <span className="text-lg md:text-xl font-bold text-foreground">{statsPosts}</span>
              <p className="text-xs md:text-sm text-muted">Posts</p>
            </div>
          </div>
        )}
      </div>
      <ReportPersonDialog
        person={{ id: user.id, name: user.name, handle: user.handle, avatar: user.avatar }}
        open={showReport}
        onClose={() => {
          setShowReport(false);
          if (blockedByReport.current) router.push("/");
        }}
        onBlock={async () => {
          await api.blockUser(currentUserId, user.id);
          blockedByReport.current = true;
        }}
      />
      {showSharePopup && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowSharePopup(false)} />
          <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-foreground">Share profile</h3>
              <button onClick={() => setShowSharePopup(false)} className="p-1.5 hover:bg-card rounded-lg transition-colors">
                <X className="w-5 h-5 text-muted" />
              </button>
            </div>
            <div className="space-y-2">
              <button onClick={copyLink} className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-border hover:bg-surface-raised transition-colors text-left">
                <LinkIcon className="w-5 h-5 text-muted" />
                <span className="text-sm text-foreground">{copied ? "Copied!" : "Copy link"}</span>
              </button>
              <button onClick={shareToWhatsApp} className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-border hover:bg-surface-raised transition-colors text-left">
                <MessageCircle className="w-5 h-5 text-[#25D366]" />
                <span className="text-sm text-foreground">WhatsApp</span>
              </button>
              <button onClick={shareToTwitter} className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-border hover:bg-surface-raised transition-colors text-left">
                <Share2 className="w-5 h-5 text-[#1DA1F2]" />
                <span className="text-sm text-foreground">Twitter</span>
              </button>
              <button onClick={shareToFacebook} className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-border hover:bg-surface-raised transition-colors text-left">
                <Share2 className="w-5 h-5 text-[#4267B2]" />
                <span className="text-sm text-foreground">Facebook</span>
              </button>
              <button onClick={shareToLinkedIn} className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-border hover:bg-surface-raised transition-colors text-left">
                <Briefcase className="w-5 h-5 text-[#0077B5]" />
                <span className="text-sm text-foreground">LinkedIn</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── Story Highlights ───

function HighlightsRow({ highlights, onViewHighlight, isOwnProfile, onAddHighlight }: { highlights: ReturnType<typeof generateProfileData>["highlights"]; onViewHighlight?: (index: number) => void; isOwnProfile?: boolean; onAddHighlight?: () => void }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 2);
  };

  useEffect(() => {
    checkScroll();
    const el = scrollRef.current;
    if (el) {
      el.addEventListener("scroll", checkScroll, { passive: true });
      const ro = new ResizeObserver(checkScroll);
      ro.observe(el);
      return () => { el.removeEventListener("scroll", checkScroll); ro.disconnect(); };
    }
  }, [highlights.length, isOwnProfile]);

  const scroll = (dir: "left" | "right") => {
    scrollRef.current?.scrollBy({ left: dir === "left" ? -200 : 200, behavior: "smooth" });
  };

  if (!highlights.length && !isOwnProfile) return null;
  return (
    <div className="px-4 md:px-8 pb-4">
      {(canScrollLeft || canScrollRight) && (
        <div className="flex items-center gap-1 mb-2 justify-end">
          <button onClick={() => scroll("left")} disabled={!canScrollLeft} className="hidden md:flex w-6 h-6 rounded-full items-center justify-center border border-border disabled:opacity-30 hover:bg-card transition-all">
            <ChevronLeft className="w-3.5 h-3.5 text-muted-strong" />
          </button>
          <button onClick={() => scroll("right")} disabled={!canScrollRight} className="hidden md:flex w-6 h-6 rounded-full items-center justify-center border border-border disabled:opacity-30 hover:bg-card transition-all">
            <ChevronRight className="w-3.5 h-3.5 text-muted-strong" />
          </button>
        </div>
      )}
      <div className="relative">
        {canScrollLeft && <div className="absolute left-0 top-0 bottom-0 w-6 md:w-8 z-10 pointer-events-none" style={{ background: "linear-gradient(to right, rgba(255,255,255,1), rgba(255,255,255,0))" }} />}
        {canScrollRight && <div className="absolute right-0 top-0 bottom-0 w-6 md:w-8 z-10 pointer-events-none" style={{ background: "linear-gradient(to left, rgba(255,255,255,1), rgba(255,255,255,0))" }} />}
        <div ref={scrollRef} className="flex gap-3 md:gap-5 overflow-x-auto pb-1" style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}>
          {isOwnProfile && (
            <button onClick={() => onAddHighlight?.()} className="flex flex-col items-center gap-1 md:gap-1.5 flex-shrink-0 group cursor-pointer">
              <div className="w-[50px] h-[50px] md:w-[68px] md:h-[68px] flex items-center justify-center">
                <div className="w-[44px] h-[44px] md:w-[58px] md:h-[58px] rounded-full border border-border flex items-center justify-center group-hover:bg-surface-raised transition-colors">
                  <Plus className="w-4 h-4 md:w-5 md:h-5 text-muted-strong" />
                </div>
              </div>
              <span className="text-[10px] md:text-[11px] text-muted-strong max-w-[52px] md:max-w-[72px] truncate">New</span>
            </button>
          )}
          {highlights.map((hl, i) => (
            <button key={hl.id} onClick={() => onViewHighlight?.(i)} className="flex flex-col items-center gap-1 md:gap-1.5 flex-shrink-0 group cursor-pointer">
              <div className={`w-[50px] h-[50px] md:w-[68px] md:h-[68px] rounded-full p-[2px] md:p-[3px] bg-gradient-to-br from-border to-card ${(hl as any).visibility === "hidden" ? "opacity-50" : ""}`}>
                <div className="w-full h-full rounded-full overflow-hidden bg-background p-[1.5px] md:p-[2px]">
                  <div className="w-full h-full rounded-full overflow-hidden border border-border">
                    {hl.cover ? (
                      <Image src={hl.cover} alt={hl.name} width={64} height={64} className="object-cover w-full h-full" />
                    ) : (
                      <div className="w-full h-full bg-subtle flex items-center justify-center">
                        <CircleDashed className="w-4 h-4 text-muted" />
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <span className="text-[10px] md:text-[11px] text-muted-strong max-w-[52px] md:max-w-[72px] truncate">{hl.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Highlight Viewer (story-like full-screen viewer for profile highlights) ───

function HighlightViewer({ highlights, startIndex, onClose }: {
  highlights: ReturnType<typeof generateProfileData>["highlights"];
  startIndex: number;
  onClose: () => void;
}) {
  const [hlIndex, setHlIndex] = useState(startIndex);
  const [imgIndex, setImgIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);

  const hl = highlights[hlIndex];
  const images = hl?.images?.length ? hl.images : (hl ? [hl.cover] : []);
  const currentImg = images[imgIndex] || hl?.cover || "";

  useEffect(() => { document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = "unset"; }; }, []);

  useEffect(() => {
    if (!hl) { onClose(); return; }
    if (paused) return;
    const interval = setInterval(() => {
      setProgress(prev => {
        if (prev >= 100) {
          // Next image in this highlight
          if (imgIndex < images.length - 1) {
            setImgIndex(i => i + 1);
            return 0;
          }
          // Next highlight
          if (hlIndex < highlights.length - 1) {
            setHlIndex(h => h + 1);
            setImgIndex(0);
            return 0;
          }
          onClose();
          return 100;
        }
        return prev + 1.5;
      });
    }, 80);
    return () => clearInterval(interval);
  }, [hlIndex, imgIndex, paused, images.length, highlights.length, onClose]);

  const goNext = () => {
    if (imgIndex < images.length - 1) { setImgIndex(i => i + 1); setProgress(0); }
    else if (hlIndex < highlights.length - 1) { setHlIndex(h => h + 1); setImgIndex(0); setProgress(0); }
    else onClose();
  };

  const goPrev = () => {
    if (imgIndex > 0) { setImgIndex(i => i - 1); setProgress(0); }
    else if (hlIndex > 0) { setHlIndex(h => h - 1); setImgIndex(0); setProgress(0); }
  };

  if (!hl) return null;

  return (
    <div className="fixed inset-0 z-[200] bg-black/95 flex items-center justify-center">
      {/* Progress bars for images in current highlight */}
      <div className="absolute top-0 left-0 right-0 z-30 flex gap-1 px-3 pt-3 max-w-md mx-auto">
        {images.map((_img: string, i: number) => (
          <div key={i} className="flex-1 h-0.5 rounded-full bg-white/30 overflow-hidden">
            <div className="h-full bg-background rounded-full transition-all duration-75 ease-linear" style={{ width: `${i < imgIndex ? 100 : i === imgIndex ? progress : 0}%` }} />
          </div>
        ))}
      </div>

      {/* Header — highlight name */}
      <div className="absolute top-6 left-0 right-0 z-30 flex items-center justify-between px-4 max-w-md mx-auto">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full overflow-hidden ring-2 ring-white/50 bg-white/10 flex items-center justify-center">
            {hl.cover ? (
              <Image src={hl.cover} alt={hl.name} width={40} height={40} className="object-cover w-full h-full rounded-full" />
            ) : (
              <CircleDashed className="w-5 h-5 text-white/50" />
            )}
          </div>
          <div>
            <span className="text-white text-sm font-semibold">{hl.name}</span>
            <span className="text-white/60 text-xs block">{hl.storyCount} {hl.storyCount === 1 ? "item" : "items"}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setPaused(p => !p)} className="p-2 hover:bg-white/10 rounded-full transition-colors">
            {paused ? (
              <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
            ) : (
              <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></svg>
            )}
          </button>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full transition-colors">
            <X className="w-6 h-6 text-white" />
          </button>
        </div>
      </div>

      {/* Navigation arrows */}
      {(hlIndex > 0 || imgIndex > 0) && (
        <button onClick={goPrev} className="absolute left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-sm flex items-center justify-center">
          <ChevronLeft className="w-5 h-5 text-white" />
        </button>
      )}
      <button onClick={goNext} className="absolute right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-sm flex items-center justify-center">
        <ChevronRight className="w-5 h-5 text-white" />
      </button>

      {/* Image */}
      <div className="w-full max-w-md aspect-[9/16] relative rounded-xl overflow-hidden bg-[#1a1a1a]">
        {currentImg ? (
          <Image src={currentImg} alt={`${hl.name} ${imgIndex + 1}`} fill sizes="(max-width: 768px) 100vw, 448px" className="object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-white/30 text-sm">No image</div>
        )}
        <div className="absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-black/60 to-transparent" />
      </div>

      {/* Tap areas */}
      <button onClick={goPrev} className="absolute left-0 top-20 w-1/4 h-[calc(100%-120px)] z-20" />
      <button onClick={goNext} className="absolute right-0 top-20 w-1/4 h-[calc(100%-120px)] z-20" />

      {/* Highlight switcher at bottom */}
      <div className="absolute bottom-4 left-0 right-0 z-30 flex gap-2 justify-center px-4 max-w-md mx-auto">
        {highlights.map((h, i) => (
          <button
            key={h.id}
            onClick={() => { setHlIndex(i); setImgIndex(0); setProgress(0); }}
            className={`w-2 h-2 rounded-full transition-all ${i === hlIndex ? "bg-background scale-125" : "bg-white/40"}`}
          />
        ))}
      </div>
    </div>
  );
}

// ─── Sidebar Cards ───

/** An organisation's logo, or a plain icon when none was provided. */
function OrgLogo({ src, alt, icon: Icon }: { src: string | null | undefined; alt: string; icon: typeof Building2 }) {
  return src
    ? <Image src={src} alt={alt} width={40} height={40} className="object-cover w-full h-full" />
    : <span className="w-full h-full flex items-center justify-center"><Icon className="w-4 h-4 text-muted" /></span>;
}

function CompaniesCard({ experience }: { experience: ReturnType<typeof generateProfileData>["experience"] }) {
  return (
    <div className="bg-background rounded-xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-semibold text-foreground">Companies</span>
        <Building2 className="w-4 h-4 text-muted" />
      </div>
      <div className="space-y-3">
        {experience.slice(0, 3).map(exp => (
          <div key={exp.id} className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg overflow-hidden bg-card">
              <OrgLogo src={exp.logo} alt={exp.company} icon={Building2} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground truncate">{exp.company}</p>
              <p className="text-xs text-muted">{exp.role}</p>
            </div>
            <span className="text-xs text-muted">{exp.period}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Only information the user actually provided is shown here
function ProfileRightSidebar({ experience }: { experience: ReturnType<typeof generateProfileData>["experience"] }) {
  return (
    <aside className="hidden xl:block w-80 flex-shrink-0 space-y-4 py-4 pl-4">
      {experience.length > 0 && <CompaniesCard experience={experience} />}
    </aside>
  );
}

// ─── Tab: Posts ───

function PostCard({ user, post }: { user: typeof users[0]; post: ReturnType<typeof generateProfileData>["userPosts"][0] }) {
  return (
    <div className="bg-background rounded-xl p-3 sm:p-4 shadow-[0_1px_3px_rgba(0,0,0,0.08)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.1)] transition-shadow duration-200">
      <div className="flex items-start gap-2.5 sm:gap-3">
        <Avatar src={user.avatar} name={user.name} alt={user.name} size={40} />
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-wrap">
              <span className="font-medium text-sm text-foreground truncate">{user.name}</span>
              {user.verified && <VerifiedBadge className="scale-90 flex-shrink-0" />}
              <span className="text-muted text-xs">&middot;</span>
              <span className="text-muted text-xs whitespace-nowrap">{post.date}</span>
            </div>
            <button className="p-1 hover:bg-card rounded transition-colors flex-shrink-0">
              <MoreHorizontal className="w-4 h-4 text-muted" />
            </button>
          </div>
          <p className="text-body text-sm mt-2">{post.content}</p>
          {post.image && (
            <div className="rounded-xl overflow-hidden mt-3">
              <Image src={post.image} alt="" width={800} height={500} className="object-cover w-full" />
            </div>
          )}
          <div className="flex items-center gap-4 mt-3 text-muted">
            <span className="flex items-center gap-1 text-xs"><Heart className="w-4 h-4" />{post.stats.likes}</span>
            <span className="flex items-center gap-1 text-xs"><MessageCircle className="w-4 h-4" />{post.stats.comments}</span>
            <span className="flex items-center gap-1 text-xs"><Share2 className="w-4 h-4" />{post.stats.shares}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfilePostCard({ post, user, isOwnProfile, isAdmin, menuOpen, setMenuOpen, startEdit, handleDelete, handleAdminRemove, initialLiked = false }: {
  post: any; user: typeof users[0]; isOwnProfile: boolean; isAdmin?: boolean;
  menuOpen: number | null; setMenuOpen: (id: number | null) => void;
  startEdit: (post: any) => void; handleDelete: (id: number) => void;
  handleAdminRemove?: (id: number) => void;
  initialLiked?: boolean;
}) {
  const { currentUserId, isSignedIn, requireGuestAuth } = useContext(AuthContext);
  const stats = post.stats || { views: "0", likes: "0", comments: "0", shares: "0" };
  const [liked, setLiked] = useState(initialLiked);
  const [likeLoading, setLikeLoading] = useState(false);
  const [likeCount, setLikeCount] = useState(stats.likes);
  const [commentCount, setCommentCount] = useState(stats.comments);
  const [saved, setSaved] = useState(false);
  const commentsAdapter: CommentsAdapter = {
    list: (cursor, limit) => api.getComments(post.id, cursor, limit),
    listReplies: (parentId, cursor, limit) => api.getCommentReplies(post.id, parentId, cursor, limit),
    add: (text, parentId) => api.addComment(post.id, currentUserId, text, parentId),
    remove: (commentId) => api.deleteComment(post.id, commentId),
    like: (commentId, liked) => api.setCommentLike(commentId, liked),
  };
  const commentsThread = useComments(commentsAdapter);
  const [commentText, setCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);

  const {
    translated: translatedFields,
    showTranslated,
    isTranslatable,
    needsLanguage,
    state: translateState,
    handleTranslate,
    toggleOriginal,
    isRtl,
  } = useContentTranslation("post", post.id, {
    content: post.content ? (looksLikeHtml(post.content) ? { html: post.content } : post.content) : undefined,
  });
  const translatedContent = translatedFields?.content ?? null;

  useEffect(() => { setLiked(initialLiked); }, [initialLiked]);

  const handleLike = () => {
    if (!isSignedIn) { requireGuestAuth("like", handleLike); return; }
    if (likeLoading) return;
    setLikeLoading(true);
    const newLiked = !liked;
    setLiked(newLiked);
    api.likePost(post.id, newLiked ? "like" : "unlike", currentUserId)
      // UX-38: the confirmation toast used to fire before the request, so it
      // claimed success even when the like failed. It now follows the result,
      // and a failure restores the previous state.
      .then(res => {
        if (res.likes) setLikeCount(res.likes);
        showToast(newLiked ? "Added to favorites" : "Removed from favorites");
      })
      .catch(() => { setLiked(!newLiked); showToast("Could not update your like"); })
      .finally(() => setLikeLoading(false));
  };

  const toggleComments = () => {
    if (!isSignedIn) { requireGuestAuth("comment", toggleComments); return; }
    commentsThread.toggleOpen();
  };

  const submitComment = async () => {
    if (!commentText.trim() || postingComment) return;
    setPostingComment(true);
    try {
      const created = await commentsThread.addComment(commentText.trim());
      if (created?.id) {
        const n = parseInt(commentCount) || 0;
        setCommentCount(String(n + 1));
      }
      setCommentText("");
    } catch { }
    setPostingComment(false);
  };

  const submitReply = async (parentId: number, text: string) => {
    const created = await commentsThread.addReply(parentId, text);
    if (created?.id) {
      const n = parseInt(commentCount) || 0;
      setCommentCount(String(n + 1));
    }
    return created;
  };

  const handleDeleteComment = (commentId: number, parentId?: number) => {
    commentsThread.deleteComment(commentId, parentId).then((res) => {
      if (typeof res?.totalComments === "number") {
        setCommentCount(String(res.totalComments));
      } else {
        const removed = typeof res?.removedCount === "number" ? res.removedCount : 1;
        const n = parseInt(commentCount) || 0;
        setCommentCount(String(Math.max(0, n - removed)));
      }
    });
  };

  return (
    <div className="rounded-xl border border-border p-3 md:p-4 bg-background hover:border-border-strong transition-colors">
      <div className="flex items-start justify-between mb-3 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Avatar src={user.avatar} name={user.name} alt={user.name} size={36} className="ring-1 ring-border" />
          <div className="min-w-0">
            <div className="flex items-center gap-1 flex-wrap">
              <span className="font-medium text-sm text-foreground">{user.name}</span>
              {user.verified && <VerifiedBadge className="scale-90" />}
              <span className="text-muted text-xs">{post.date}</span>
              {post.visibility === "circle" && <CircleOnlyBadge className="ml-0.5" />}
            </div>
            <span className="text-xs text-muted truncate block">{user.title}</span>
            {post.type === "post" && post.description && (
              <span className="text-[10px] text-accent flex items-center gap-0.5 mt-0.5"><MapPin className="w-2.5 h-2.5" />{post.description}</span>
            )}
          </div>
        </div>
        <div className="relative flex-shrink-0">
          <button onClick={() => setMenuOpen(menuOpen === post.id ? null : post.id)} className="p-1.5 hover:bg-card rounded-lg transition-colors">
            <MoreVertical className="w-4 h-4 text-muted" />
          </button>
          {menuOpen === post.id && (
            <div className="absolute right-0 top-9 bg-background rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.12)] border border-border py-1.5 z-20 min-w-[160px] animate-in fade-in slide-in-from-top-1 duration-150" onClick={e => e.stopPropagation()}>
              {isOwnProfile && (
                <>
                  <button onClick={(e) => { e.stopPropagation(); startEdit(post); }} className="w-full text-left px-3.5 py-2.5 text-xs text-foreground hover:bg-surface-raised flex items-center gap-2.5 transition-colors">
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); handleDelete(post.id); }} className="w-full text-left px-3.5 py-2.5 text-xs text-accent hover:bg-surface-raised flex items-center gap-2.5 transition-colors">
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </>
              )}
              {!isOwnProfile && isAdmin && (
                <button onClick={(e) => { e.stopPropagation(); handleAdminRemove?.(post.id); }} className="w-full text-left px-3.5 py-2.5 text-xs text-accent hover:bg-surface-raised flex items-center gap-2.5 transition-colors">
                  <Trash2 className="w-3.5 h-3.5" /> Remove (Admin)
                </button>
              )}
              {!isOwnProfile && !isAdmin && (
                <>
                <button onClick={(e) => { e.stopPropagation(); setMenuOpen(null); }} className="w-full text-left px-3.5 py-2.5 text-xs text-muted-strong hover:bg-surface-raised flex items-center gap-2.5 transition-colors">
                  <EyeOff className="w-3.5 h-3.5" /> Not interested
                </button>
                <ReportMenuItem postId={post.id} onSelect={() => setMenuOpen(null)} className="w-full text-left px-3.5 py-2.5 text-xs text-muted-strong hover:bg-surface-raised flex items-center gap-2.5 transition-colors" />
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {post.title && <h3 className="font-semibold text-foreground mb-1">{post.title}</h3>}
      {post.content && (
        <>
          <div
            className="text-[15px] text-body mb-1 [&_b]:font-bold [&_i]:italic [&_a]:text-accent [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
            dir={isRtl ? "rtl" : undefined}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(showTranslated && translatedContent ? translatedContent : post.content) }}
          />
          {isTranslatable && (
            <div className="mb-3">
              <TranslateControl
                needsLanguage={needsLanguage}
                showTranslated={showTranslated}
                state={translateState}
                handleTranslate={handleTranslate}
                toggleOriginal={toggleOriginal}
              />
            </div>
          )}
        </>
      )}
      {Array.isArray(post.media) && post.media.length > 1 ? (
        <PostMediaCarousel media={post.media} />
      ) : post.image && (
        <div className="rounded-xl overflow-hidden mb-3">
          <Image src={post.image} alt="" width={800} height={400} className="object-cover w-full" unoptimized />
        </div>
      )}
      {/* Interactive Stats */}
      <div className="flex items-center justify-between pt-2 border-t border-subtle">
        <div className="flex items-center gap-4 text-muted">
          <button onClick={handleLike} disabled={likeLoading} className={`flex items-center gap-1 text-xs transition-colors ${liked ? "text-accent" : "hover:text-muted-strong"} ${likeLoading ? "opacity-70 cursor-not-allowed" : ""}`}>
            <Heart className={`w-3.5 h-3.5 ${liked ? "fill-accent" : ""}`} />{likeCount}
          </button>
          <button onClick={toggleComments} className={`flex items-center gap-1 text-xs transition-colors ${commentsThread.open ? "text-accent" : "hover:text-muted-strong"}`}>
            <MessageCircle className={`w-3.5 h-3.5 ${commentsThread.open ? "fill-accent/10" : ""}`} />{commentCount}
          </button>
          <span className="flex items-center gap-1 text-xs"><Share2 className="w-3.5 h-3.5" />{stats.shares}</span>
        </div>
        <SaveBookmarkButton postId={post.id} />
      </div>
      {/* Comments Section */}
      {commentsThread.open && (
        <div className="mt-3 pt-3 border-t border-subtle">
          <div className="flex items-center gap-2 mb-3">
            <Avatar src={user.avatar} name={user.name} alt={user.name} size={28} className="ring-1 ring-border" />
            <div className="flex-1 flex items-center gap-1.5 bg-card rounded-full px-3 py-1.5">
              <input
                value={commentText}
                onChange={e => setCommentText(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") submitComment(); }}
                placeholder="Write a comment..."
                className="flex-1 bg-transparent text-xs outline-none text-body placeholder:text-muted"
              />
              <button onClick={submitComment} disabled={!commentText.trim() || postingComment} className="text-accent disabled:text-muted transition-colors">
                {postingComment ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
          {commentsThread.loading ? (
            <div className="flex justify-center py-3"><Loader2 className="w-4 h-4 animate-spin text-muted" /></div>
          ) : commentsThread.comments.length > 0 ? (
            <div className="space-y-2.5 max-h-[240px] overflow-y-auto">
              {commentsThread.comments.map(c => (
                <CommentThread
                  key={c.id}
                  comment={c}
                  currentUserId={currentUserId}
                  userTz={getUserTimezone()}
                  replyState={commentsThread.replyState[c.id]}
                  onDelete={handleDeleteComment}
                  onToggleReplies={commentsThread.toggleReplies}
                  onLoadMoreReplies={commentsThread.loadMoreReplies}
                  onSubmitReply={submitReply}
                  onLike={commentsThread.canLike ? commentsThread.toggleLike : undefined}
                />
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted text-center py-2">No comments yet</p>
          )}
        </div>
      )}
    </div>
  );
}

function PostsTab({ user, profile }: { user: typeof users[0]; profile: ReturnType<typeof generateProfileData> }) {
  const { currentUserId, userRole } = useContext(AuthContext);
  const isOwnProfile = user.id === currentUserId;
  const isAdmin = userRole === "ADMIN";
  const [dbPosts, setDbPosts] = useState<any[]>([]);
  const [menuOpen, setMenuOpen] = useState<number | null>(null);
  const [editingPost, setEditingPost] = useState<any>(null);
  const [editContent, setEditContent] = useState("");
  const [saving, setSaving] = useState(false);

  // Admin Removal State
  const [removalId, setRemovalId] = useState<number | null>(null);
  const [removalReason, setRemovalReason] = useState("Spam");
  const [isDeleting, setIsDeleting] = useState(false);

  const removalReasons = [
    { value: "Spam", label: "Spam / Commercial", description: "Promotional or repetitive content" },
    { value: "Harassment", label: "Harassment / Hate", description: "Targeted abuse or hate speech" },
    { value: "Inappropriate Content", label: "Inappropriate", description: "NSFW or graphic content" },
    { value: "Misinformation", label: "Misinformation", description: "False or misleading claims" },
    { value: "Copyright Violation", label: "Copyright", description: "Stolen or infringing content" },
    { value: "Other", label: "Other", description: "Violates other community guidelines" },
  ];

  const [likedPostIds, setLikedPostIds] = useState<Set<number>>(new Set());

  const fetchPosts = () => {
    api.getPosts({ userId: user.id })
      .then(posts => setDbPosts(posts))
      .catch(() => { });
  };
  useEffect(() => {
    fetchPosts();
    if (currentUserId) {
      api.getLikedPosts(currentUserId).then(ids => setLikedPostIds(new Set(ids))).catch(() => { });
    }
  }, [user.id, currentUserId]);

  const editEditorRef = useRef<HTMLDivElement>(null);

  const handleDelete = async (postId: number) => {
    setMenuOpen(null);
    try {
      await api.deletePost(postId);
      setDbPosts(prev => prev.filter(p => p.id !== postId));
      window.dispatchEvent(new Event("albiz-post-created"));
    } catch (err) {
      console.error("Delete failed:", err);
    }
  };

  const handleAdminRemove = (postId: number) => {
    setRemovalId(postId);
    setMenuOpen(null);
  };

  const confirmAdminRemove = async () => {
    if (!removalId || isDeleting) return;
    setIsDeleting(true);
    try {
      await api.adminDeletePost(removalId, removalReason);
      setDbPosts(prev => prev.filter(p => p.id !== removalId));
      setRemovalId(null);
      window.dispatchEvent(new Event("albiz-post-created"));
    } catch (err) {
      console.error("Admin remove failed:", err);
    } finally {
      setIsDeleting(false);
    }
  };

  const startEdit = (post: any) => {
    setEditingPost(post);
    setEditContent(post.content || "");
    setMenuOpen(null);
    // Set editor content after render
    setTimeout(() => {
      if (editEditorRef.current) editEditorRef.current.innerHTML = post.content || "";
    }, 50);
  };

  const saveEdit = async () => {
    if (!editingPost) return;
    setSaving(true);
    const html = editEditorRef.current?.innerHTML || editContent;
    try {
      await api.editPost(editingPost.id, { content: html });
      setDbPosts(prev => prev.map(p => p.id === editingPost.id ? { ...p, content: html } : p));
      window.dispatchEvent(new Event("albiz-post-created"));
    } catch { }
    setEditingPost(null);
    setSaving(false);
  };

  // Close menu when clicking outside
  useEffect(() => {
    if (menuOpen === null) return;
    const close = () => setMenuOpen(null);
    setTimeout(() => document.addEventListener("click", close), 0);
    return () => document.removeEventListener("click", close);
  }, [menuOpen]);

  // Only use DB posts — don't mix in static data (static posts reappear after deletion)
  const allUserPosts = dbPosts;

  return (
    <>
      {/* Edit Modal — full Create Post interface */}
      {editingPost && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-2 md:p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setEditingPost(null)} />
          <div className="relative bg-background rounded-xl md:rounded-2xl shadow-2xl w-full max-w-xl max-h-[95vh] md:max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between p-3 md:p-5 border-b border-subtle">
              <span className="text-lg md:text-xl font-semibold text-foreground">Edit Post</span>
              <button onClick={() => setEditingPost(null)} className="p-1.5 md:p-2 hover:bg-card rounded-lg"><X className="w-5 h-5 text-muted" /></button>
            </div>
            {/* User Info */}
            <div className="flex items-center gap-2 md:gap-3 px-3 md:px-5 py-3 md:py-4">
              <Avatar src={user.avatar} name={user.name} alt={user.name} size={48} className="ring-2 ring-accent ring-offset-2 ring-offset-white" />
              <span className="font-semibold text-sm md:text-base text-foreground">{user.name}</span>
            </div>
            {/* Formatting Toolbar */}
            <div className="px-3 md:px-5 pb-2">
              <div className="flex items-center gap-0.5 md:gap-1">
                <button onMouseDown={e => e.preventDefault()} onClick={() => { editEditorRef.current?.focus(); document.execCommand("bold"); }} className="p-1.5 md:p-2 hover:bg-card rounded-lg transition-colors text-muted-strong" title="Bold"><Bold className="w-4 h-4 md:w-5 md:h-5" /></button>
                <button onMouseDown={e => e.preventDefault()} onClick={() => { editEditorRef.current?.focus(); document.execCommand("italic"); }} className="p-1.5 md:p-2 hover:bg-card rounded-lg transition-colors text-muted-strong" title="Italic"><Italic className="w-4 h-4 md:w-5 md:h-5" /></button>
                <button onMouseDown={e => e.preventDefault()} onClick={() => { editEditorRef.current?.focus(); document.execCommand("createLink", false, window.getSelection()?.toString() || ""); }} className="p-1.5 md:p-2 hover:bg-card rounded-lg transition-colors text-muted-strong" title="Link"><LinkIcon className="w-4 h-4 md:w-5 md:h-5" /></button>
                <button onMouseDown={e => e.preventDefault()} onClick={() => { editEditorRef.current?.focus(); document.execCommand("insertUnorderedList"); }} className="p-1.5 md:p-2 hover:bg-card rounded-lg transition-colors text-muted-strong" title="Bullet List"><List className="w-4 h-4 md:w-5 md:h-5" /></button>
                <button onMouseDown={e => e.preventDefault()} onClick={() => { editEditorRef.current?.focus(); document.execCommand("insertOrderedList"); }} className="p-1.5 md:p-2 hover:bg-card rounded-lg transition-colors text-muted-strong" title="Numbered List"><ListOrdered className="w-4 h-4 md:w-5 md:h-5" /></button>
              </div>
            </div>
            {/* Content Editor */}
            <div className="px-3 md:px-5 pb-3 md:pb-4">
              <div className="bg-card rounded-xl p-3 md:p-4 min-h-[100px] md:min-h-[120px]">
                <div
                  ref={editEditorRef}
                  contentEditable
                  suppressContentEditableWarning
                  onInput={() => setEditContent(editEditorRef.current?.innerHTML || "")}
                  data-placeholder="What's on your mind?"
                  className="w-full bg-transparent text-body text-sm md:text-base outline-none min-h-[80px] md:min-h-[100px] empty:before:content-[attr(data-placeholder)] empty:before:text-muted empty:before:pointer-events-none [&_b]:font-bold [&_i]:italic [&_a]:text-accent [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                />
              </div>
            </div>
            {/* Image preview */}
            {editingPost.image && (
              <div className="px-3 md:px-5 pb-3 md:pb-4">
                <div className="flex gap-2 md:gap-3 flex-wrap">
                  <div className="relative w-24 h-20 md:w-32 md:h-28 rounded-xl overflow-hidden">
                    <Image src={editingPost.image} alt="" width={128} height={112} className="object-cover w-full h-full" unoptimized />
                  </div>
                </div>
              </div>
            )}
            {/* Action Icons */}
            <div className="px-3 md:px-5 pb-3 md:pb-4">
              <div className="flex items-center gap-1 md:gap-2">
                <button className="p-2 md:p-2.5 hover:bg-card rounded-lg transition-colors text-muted" title="Upload Image"><ImagePlus className="w-4 h-4 md:w-5 md:h-5" /></button>
                <button onMouseDown={e => e.preventDefault()} onClick={() => { editEditorRef.current?.focus(); document.execCommand("insertText", false, " "); }} className="p-2 md:p-2.5 hover:bg-card rounded-lg transition-colors text-muted" title="Emoji"><Smile className="w-4 h-4 md:w-5 md:h-5" /></button>
                <button className="p-2 md:p-2.5 hover:bg-card rounded-lg transition-colors text-muted" title="Location"><MapPin className="w-4 h-4 md:w-5 md:h-5" /></button>
                <button onMouseDown={e => e.preventDefault()} onClick={() => { editEditorRef.current?.focus(); document.execCommand("insertText", false, "#"); }} className="p-2 md:p-2.5 hover:bg-card rounded-lg transition-colors text-muted" title="Hashtag"><Hash className="w-4 h-4 md:w-5 md:h-5" /></button>
              </div>
            </div>
            {/* Footer */}
            <div className="flex items-center justify-between px-3 md:px-5 py-3 md:py-4 border-t border-subtle">
              <span className="text-xs md:text-sm text-muted">{(editEditorRef.current?.innerText || "").length}/1000</span>
              <div className="flex items-center gap-2 md:gap-3">
                <button onClick={() => setEditingPost(null)} className="px-3 md:px-4 py-1.5 md:py-2 text-xs md:text-sm font-medium text-muted-strong border border-border rounded-full hover:bg-card transition-colors">Cancel</button>
                <button onClick={saveEdit} disabled={saving} className="px-4 md:px-5 py-1.5 md:py-2 text-xs md:text-sm font-medium bg-accent-strong text-white rounded-full hover:bg-accent-strong-hover transition-colors disabled:opacity-40 flex items-center gap-1.5">
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {allUserPosts.length > 0 ? (
        allUserPosts.map(post => (
          <ProfilePostCard
            key={`post-${post.id}`}
            post={post}
            user={user}
            isOwnProfile={isOwnProfile}
            isAdmin={isAdmin}
            menuOpen={menuOpen}
            setMenuOpen={setMenuOpen}
            startEdit={startEdit}
            handleDelete={handleDelete}
            handleAdminRemove={handleAdminRemove}
            initialLiked={likedPostIds.has(post.id)}
          />
        ))
      ) : (
        <div className="flex flex-col items-center justify-center py-16 px-4 text-center bg-background rounded-xl border border-border">
          <div className="w-16 h-16 bg-card rounded-full flex items-center justify-center mb-4">
            <Camera className="w-8 h-8 text-muted" />
          </div>
          <h3 className="text-lg font-semibold text-foreground">No Posts Yet</h3>
          <p className="text-sm text-muted mt-1 max-w-sm mx-auto">
            {isOwnProfile ? "Share your first post with your network." : `When ${user.name} shares posts, they will appear here.`}
          </p>
        </div>
      )}

      {/* Admin Removal Modal */}
      <AdminModal
        isOpen={removalId !== null}
        onClose={() => !isDeleting && setRemovalId(null)}
        title="Remove Post"
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-strong">Are you sure you want to remove this post? The author will be notified.</p>
          <div>
            <label className="text-xs font-semibold text-foreground mb-1.5 block">Reason for removal</label>
            <Dropdown
              value={removalReason}
              onChange={setRemovalReason}
              options={removalReasons}
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button
              onClick={() => setRemovalId(null)}
              disabled={isDeleting}
              className="flex-1 px-4 py-2.5 text-sm font-medium border border-border rounded-xl hover:bg-card transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={confirmAdminRemove}
              disabled={isDeleting}
              className="flex-1 px-4 py-2.5 text-sm font-medium bg-accent-strong text-white rounded-xl hover:bg-accent-strong-hover transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Remove Post"}
            </button>
          </div>
        </div>
      </AdminModal>

    </>
  );
}

// ─── Tab: Articles ───

const ARTICLE_STATUS_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  draft: { bg: "#f5f5f5", text: "#525252", label: "Draft" },
  submitted: { bg: "#FFFBEB", text: "#D97706", label: "Pending Review" },
  under_review: { bg: "#FFFBEB", text: "#D97706", label: "Pending Review" },
  revision_requested: { bg: "#FFF5F5", text: "#F44444", label: "Revision Requested" },
  approved: { bg: "#F0FDF4", text: "#22c55e", label: "Approved" },
  published: { bg: "#EFF6FF", text: "#3B82F6", label: "Published" },
};

const ARTICLE_FILTERS = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft", statuses: ["draft"] },
  { key: "pending", label: "Pending Review", statuses: ["submitted", "under_review"] },
  { key: "approved", label: "Approved", statuses: ["approved"] },
  { key: "published", label: "Published", statuses: ["published"] },
];

function ArticlesTab({ user, isOwnProfile }: { user: any; isOwnProfile: boolean }) {
  const router = useRouter();
  const { currentUserId, userRole } = useContext(AuthContext);
  const { setShowCreateArticle, setEditArticleId, articleRefreshKey } = useContext(StoryContext);
  const [articles, setArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [sortDesc, setSortDesc] = useState(true);
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [menuOpen, setMenuOpen] = useState<number | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    const fetchArticles = async () => {
      setLoading(true);
      try {
        // Own profile with auth: fetch all statuses; otherwise: only published
        const statusParam = isOwnProfile ? "all" : "";
        const url = `/api/posts?userId=${user.id}${statusParam ? `&status=${statusParam}` : ""}`;
        const res = await fetch(url);
        if (!res.ok) { setArticles([]); return; }
        const data = await res.json();
        // Filter to articles only (have a title and articleContent)
        setArticles(
          (Array.isArray(data) ? data : []).filter(
            (p: any) => p.title && (p.articleContent || p.type === "article")
          )
        );
      } catch {
        setArticles([]);
      } finally {
        setLoading(false);
      }
    };
    fetchArticles();
  }, [user?.id, isOwnProfile, articleRefreshKey]);

  // Close menu on outside click
  useEffect(() => {
    if (menuOpen === null) return;
    const close = () => setMenuOpen(null);
    setTimeout(() => document.addEventListener("click", close), 0);
    return () => document.removeEventListener("click", close);
  }, [menuOpen]);

  const handleDelete = async (id: number) => {
    setDeleting(true);
    try {
      await fetch(`/api/posts?id=${id}`, { method: "DELETE" });
      setArticles(prev => prev.filter(a => a.id !== id));
    } catch {}
    setDeleting(false);
    setDeleteConfirm(null);
    setMenuOpen(null);
  };

  // Count articles per filter
  const counts = ARTICLE_FILTERS.reduce((acc, f) => {
    if (f.key === "all") {
      acc[f.key] = articles.length;
    } else {
      acc[f.key] = articles.filter(a => f.statuses!.includes(a.status || "draft")).length;
    }
    return acc;
  }, {} as Record<string, number>);

  // Apply filter
  const currentFilter = ARTICLE_FILTERS.find(f => f.key === filter) || ARTICLE_FILTERS[0];
  const filtered = filter === "all"
    ? articles
    : articles.filter(a => currentFilter.statuses!.includes(a.status || "draft"));

  // Apply sort
  const sorted = [...filtered].sort((a, b) => {
    const da = new Date(a.updatedAt || a.date || a.createdAt).getTime();
    const db = new Date(b.updatedAt || b.date || b.createdAt).getTime();
    return sortDesc ? db - da : da - db;
  });

  // For non-own profiles, only show published
  const visibleArticles = isOwnProfile ? sorted : sorted.filter(a => a.status === "published" || !a.status);

  const getMetaText = (article: any) => {
    const status = article.status || "draft";
    const date = article.updatedAt || article.date || article.createdAt;
    const formattedDate = date ? new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
    const wc = article.articleContent?.paragraphs
      ? article.articleContent.paragraphs.join(" ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().split(/\s+/).length
      : 0;
    const wordStr = wc > 0 ? ` · ${wc.toLocaleString()} words` : "";

    if (status === "draft") return `Last edited: ${formattedDate}${wordStr}`;
    if (status === "submitted" || status === "under_review") return `Last edited: ${formattedDate}${wordStr}`;
    if (status === "approved") return `Reviewed on: ${formattedDate}`;
    if (status === "published") return `Published on: ${formattedDate}${wordStr}`;
    return formattedDate;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-5 h-5 animate-spin text-muted" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filters + Sort (own profile only) */}
      {isOwnProfile && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {ARTICLE_FILTERS.map(f => {
              const count = counts[f.key] || 0;
              const isActive = filter === f.key;
              return (
                <button
                  key={f.key}
                  onClick={() => setFilter(f.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? "bg-accent-strong text-white"
                      : "bg-card text-muted-strong hover:bg-card-hover"
                  }`}
                >
                  {f.label}{f.key !== "all" && count > 0 ? ` (${count})` : ""}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => setSortDesc(!sortDesc)}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-muted-strong bg-card hover:bg-card-hover rounded-lg transition-colors cursor-pointer"
            >
              {sortDesc ? "Latest" : "Oldest"}
              <ChevronDown className={`w-3 h-3 transition-transform ${sortDesc ? "" : "rotate-180"}`} />
            </button>
            <button
              onClick={() => setViewMode(viewMode === "list" ? "grid" : "list")}
              className="p-1.5 text-muted-strong bg-card hover:bg-card-hover rounded-lg transition-colors cursor-pointer"
            >
              {viewMode === "list" ? <LayoutGrid className="w-3.5 h-3.5" /> : <LayoutList className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      )}

      {/* Article list */}
      {visibleArticles.length > 0 ? (
        <div className={viewMode === "grid" ? "grid grid-cols-1 sm:grid-cols-2 gap-3" : "space-y-2"}>
          {visibleArticles.map(article => {
            const sc = ARTICLE_STATUS_COLORS[article.status || "draft"] || ARTICLE_STATUS_COLORS.draft;
            return (
              <div
                key={article.id}
                className={`bg-background rounded-xl border border-subtle hover:border-[#e0e0e0] transition-colors ${
                  isOwnProfile && (article.status === "draft" || article.status === "revision_requested") ? "cursor-pointer" : ""
                }`}
                onClick={() => {
                  if (isOwnProfile && (article.status === "draft" || article.status === "revision_requested")) {
                    setEditArticleId(article.id); setShowCreateArticle(true);
                  } else if (article.status === "published") {
                    router.push(`/article/${article.id}`);
                  }
                }}
              >
                <div className="flex items-start gap-3 p-3">
                  {/* Thumbnail */}
                  {article.image && (
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg overflow-hidden flex-shrink-0">
                      <Image
                        src={article.image}
                        alt=""
                        width={80}
                        height={80}
                        className="object-cover w-full h-full"
                        unoptimized
                      />
                    </div>
                  )}
                  {!article.image && (
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg bg-card flex items-center justify-center flex-shrink-0">
                      <FileText className="w-6 h-6 text-muted" />
                    </div>
                  )}

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-semibold text-foreground line-clamp-2 leading-snug">
                      {article.title}
                    </h4>
                    <p className="text-xs text-muted mt-1">{getMetaText(article)}</p>
                  </div>

                  {/* Status + Menu */}
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {isOwnProfile && (
                      <span
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                        style={{ backgroundColor: sc.bg, color: sc.text }}
                      >
                        {sc.label}
                      </span>
                    )}
                    {isOwnProfile && (
                      <div className="relative">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setMenuOpen(menuOpen === article.id ? null : article.id);
                          }}
                          className="p-1 hover:bg-card rounded-lg transition-colors cursor-pointer"
                        >
                          <MoreHorizontal className="w-4 h-4 text-muted" />
                        </button>
                        {menuOpen === article.id && (
                          <div className="absolute right-0 top-full mt-1 bg-background border border-border rounded-xl shadow-lg z-20 min-w-[140px] py-1">
                            {(article.status === "draft" || article.status === "revision_requested") && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMenuOpen(null);
                                  setEditArticleId(article.id); setShowCreateArticle(true);
                                }}
                                className="w-full px-3 py-2 text-left text-sm text-foreground hover:bg-card transition-colors"
                              >
                                Edit
                              </button>
                            )}
                            {article.status === "published" && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMenuOpen(null);
                                  router.push(`/article/${article.id}`);
                                }}
                                className="w-full px-3 py-2 text-left text-sm text-foreground hover:bg-card transition-colors"
                              >
                                View
                              </button>
                            )}
                            {article.status === "draft" && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteConfirm(article.id);
                                  setMenuOpen(null);
                                }}
                                className="w-full px-3 py-2 text-left text-sm text-accent hover:bg-card transition-colors"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-16 px-4 text-center bg-background rounded-xl border border-border">
          <div className="w-16 h-16 bg-card rounded-full flex items-center justify-center mb-4">
            <FileText className="w-8 h-8 text-muted" />
          </div>
          <p className="text-sm text-muted mt-1 max-w-sm mx-auto">
            {isOwnProfile
              ? "You haven't written any articles yet."
              : `${user.name} hasn't published any articles yet.`}
          </p>
          {isOwnProfile && (
            <button
              onClick={() => setShowCreateArticle(true)}
              className="mt-4 px-5 py-2 rounded-full bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer"
            >
              Write your first article
            </button>
          )}
        </div>
      )}

      {visibleArticles.length > 0 && (
        <p className="text-center text-xs text-muted py-4">No more articles</p>
      )}

      {/* Delete confirmation */}
      {deleteConfirm !== null && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !deleting && setDeleteConfirm(null)} />
          <div className="relative bg-background rounded-xl shadow-xl w-full max-w-sm mx-4 p-5">
            <p className="text-sm text-muted-strong mb-4">Are you sure you want to delete this draft? This cannot be undone.</p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteConfirm(null)}
                disabled={deleting}
                className="flex-1 px-4 py-2 text-sm font-medium border border-border rounded-xl hover:bg-card transition-colors disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deleteConfirm)}
                disabled={deleting}
                className="flex-1 px-4 py-2 text-sm font-medium bg-accent-strong text-white rounded-xl hover:bg-accent-strong-hover transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Tab: About ───

function AboutTab({ profile }: { profile: ReturnType<typeof generateProfileData> }) {
  return (
    <div className="space-y-6">
      <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
        <p className="text-[15px] text-body leading-relaxed">{profile.bio}</p>
      </div>

      <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
        <div className="flex items-center gap-2 mb-4">
          <Briefcase className="w-4 h-4 text-muted" />
          <span className="text-sm font-semibold text-foreground">Experience</span>
        </div>
        <div className="space-y-0">
          {profile.experience.map((exp, i) => (
            <div key={exp.id} className="flex gap-3 relative">
              {i < profile.experience.length - 1 && (
                <div className="absolute left-5 top-12 w-px h-[calc(100%-12px)] bg-border" />
              )}
              <div className="w-10 h-10 rounded-lg overflow-hidden bg-card flex-shrink-0 z-10">
                <OrgLogo src={exp.logo} alt={exp.company} icon={Building2} />
              </div>
              <div className="flex-1 min-w-0 pb-5">
                <p className="text-sm font-medium text-foreground">{exp.role}</p>
                <p className="text-xs text-muted">{exp.company} &middot; {exp.period}</p>
                <p className="text-xs text-muted-strong mt-1.5 leading-relaxed">{exp.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
        <div className="flex items-center gap-2 mb-4">
          <GraduationCap className="w-4 h-4 text-muted" />
          <span className="text-sm font-semibold text-foreground">Education</span>
        </div>
        <div className="space-y-4">
          {profile.education.map(edu => (
            <div key={edu.id} className="flex gap-3">
              <div className="w-10 h-10 rounded-lg overflow-hidden bg-card flex-shrink-0">
                <OrgLogo src={edu.logo} alt={edu.school} icon={GraduationCap} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground">{edu.school}</p>
                <p className="text-xs text-muted">{edu.degree}</p>
                <p className="text-xs text-muted">{edu.period}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
        <div className="flex items-center gap-2 mb-4">
          <Zap className="w-4 h-4 text-muted" />
          <span className="text-sm font-semibold text-foreground">Skills</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {profile.skills.map(skill => (
            <span key={skill} className="px-3 py-1.5 rounded-full bg-card text-xs text-muted-strong border border-border">{skill}</span>
          ))}
        </div>
      </div>

      <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
        <div className="flex items-center gap-2 mb-4">
          <Heart className="w-4 h-4 text-muted" />
          <span className="text-sm font-semibold text-foreground">Interests</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {profile.interests.map(interest => (
            <span key={interest} className="px-3 py-1.5 rounded-full text-xs font-medium text-accent bg-accent/5 border border-accent/15">{interest}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Tab: Social Life ───

function SocialLifeTab({ realStats, socialData, socialLoading, socialError, analyticsData, analyticsLoading, isOwnProfile }: {
  realStats?: { followers: number; following: number; posts: number } | null;
  socialData: any;
  socialLoading: boolean;
  socialError: boolean;
  analyticsData: any;
  analyticsLoading: boolean;
  isOwnProfile: boolean;
}) {
  const fmt = (num: number) => {
    if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'm';
    if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return num.toString();
  };

  if (socialLoading && analyticsLoading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
            <div className="h-4 w-28 bg-subtle rounded mb-4 animate-pulse" />
            <div className="grid grid-cols-3 gap-3">
              {[1, 2, 3].map(j => (
                <div key={j} className="text-center">
                  <div className="h-6 w-10 bg-subtle rounded mx-auto mb-1 animate-pulse" />
                  <div className="h-3 w-14 bg-card rounded mx-auto animate-pulse" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (socialError) {
    return (
      <div className="bg-background rounded-xl p-8 shadow-[0_1px_3px_rgba(0,0,0,0.08)] text-center">
        <p className="text-sm text-muted">Could not load data. Try refreshing the page.</p>
      </div>
    );
  }

  const stats = socialData?.stats;
  const connections: any[] = socialData?.mutualConnections || [];
  const analytics = analyticsData;
  const score = analytics?.creatorScore;
  const completion = analytics?.profileCompletion;
  const content = analytics?.content;
  const activity = analytics?.activity;
  const audience = analytics?.audience;

  return (
    <div className="space-y-4">
      {/* Creator Score */}
      {score && (
        <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-accent" />
              <span className="text-sm font-semibold text-foreground">Creator Score</span>
            </div>
            <span className="text-2xl font-bold text-foreground">{score.score}</span>
          </div>
          <div className="space-y-2">
            {([
              ["Content", score.signals.content],
              ["Engagement", score.signals.engagement],
              ["Audience", score.signals.audience],
              ["Consistency", score.signals.consistency],
              ["Profile", score.signals.profile],
            ] as [string, number][]).map(([label, value]) => (
              <div key={label} className="flex items-center gap-3">
                <span className="text-xs text-muted w-20">{label}</span>
                <div className="flex-1 h-1.5 bg-subtle rounded-full overflow-hidden">
                  <div className="h-full bg-accent rounded-full" style={{ width: `${value}%` }} />
                </div>
                <span className="text-xs text-muted-strong w-7 text-right">{value}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Profile Completion — only on own profile */}
      {isOwnProfile && completion && completion.percentage < 100 && (
        <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold text-foreground">Profile Completion</span>
            <span className="text-sm font-bold text-foreground">{completion.percentage}%</span>
          </div>
          <div className="h-2 bg-subtle rounded-full overflow-hidden mb-3">
            <div className="h-full bg-accent rounded-full transition-all" style={{ width: `${completion.percentage}%` }} />
          </div>
          {completion.missing.length > 0 && (
            <div className="space-y-1.5">
              {completion.missing.map((item: string) => (
                <div key={item} className="flex items-center gap-2">
                  <div className="w-3.5 h-3.5 rounded-full border border-border-strong" />
                  <span className="text-xs text-muted">{item}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Audience */}
      <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
          {[
            { label: "Followers", value: fmt(audience?.followers ?? realStats?.followers ?? stats?.followers ?? 0) },
            { label: "Following", value: fmt(audience?.following ?? realStats?.following ?? stats?.following ?? 0) },
            { label: "Ratio", value: audience?.ratio != null ? audience.ratio.toFixed(1) : "—" },
            { label: "New (30d)", value: audience?.recentFollowers != null ? `+${fmt(audience.recentFollowers)}` : "—" },
          ].map(s => (
            <div key={s.label}>
              <span className="text-lg font-bold text-foreground block">{s.value}</span>
              <span className="text-xs text-muted">{s.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Content Overview */}
      {content && (
        <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="w-4 h-4 text-muted" />
            <span className="text-sm font-semibold text-foreground">Content</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Posts", count: content.posts.count, likes: content.posts.likes, views: content.posts.views },
              { label: "Articles", count: content.articles.count, likes: content.articles.likes, views: content.articles.views },
              { label: "Stories", count: content.stories.count, likes: content.stories.likes, views: content.stories.views },
              { label: "Shorts", count: content.shorts.count, likes: content.shorts.likes, views: content.shorts.views },
            ].map(c => (
              <div key={c.label} className="text-center p-3 rounded-lg bg-surface-raised">
                <span className="text-lg font-bold text-foreground block">{fmt(c.count)}</span>
                <span className="text-xs text-muted block mb-2">{c.label}</span>
                <div className="flex justify-center gap-3 text-[10px] text-muted">
                  <span>{fmt(c.likes)} likes</span>
                  <span>{fmt(c.views)} views</span>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 pt-3 border-t border-subtle flex justify-between items-center">
            <span className="text-xs text-muted">Total engagement</span>
            <span className="text-sm font-semibold text-foreground">{fmt(content.totalEngagement)}</span>
          </div>
        </div>
      )}

      {/* Activity */}
      {activity && (
        <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <div className="flex items-center gap-2 mb-4">
            <Flame className="w-4 h-4 text-muted" />
            <span className="text-sm font-semibold text-foreground">Activity</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div>
              <span className="text-lg font-bold text-foreground block">{activity.last30Days}</span>
              <span className="text-xs text-muted">Last 30 days</span>
            </div>
            <div>
              <span className="text-lg font-bold text-foreground block">{activity.streak > 0 ? `${activity.streak}w` : "—"}</span>
              <span className="text-xs text-muted">Streak</span>
            </div>
            <div>
              <span className="text-lg font-bold text-foreground block">{activity.mostActiveDay ? activity.mostActiveDay.slice(0, 3) : "—"}</span>
              <span className="text-xs text-muted">Most active</span>
            </div>
            <div>
              <span className="text-lg font-bold text-foreground block">{activity.joinedDate}</span>
              <span className="text-xs text-muted">Joined</span>
            </div>
          </div>
        </div>
      )}

      {/* Mutual Connections */}
      {connections.length > 0 && (
        <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <div className="flex items-center gap-2 mb-4">
            <Users className="w-4 h-4 text-muted" />
            <span className="text-sm font-semibold text-foreground">Mutual Connections</span>
          </div>
          <div className="space-y-0.5">
            {connections.map((conn: any) => (
              <Link key={conn.id} href={`/${conn.handle}`} className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-surface-raised transition-colors">
                <Avatar src={conn.avatar} name={conn.name} alt={conn.name} size={40} className="ring-1 ring-border" />
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-medium text-foreground truncate block">{conn.name}</span>
                  {conn.title && <p className="text-xs text-muted truncate">{conn.title}</p>}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Tab: Achievements ───

function AchievementsTab({ socialData, socialLoading, socialError }: {
  socialData: any;
  socialLoading: boolean;
  socialError: boolean;
}) {
  if (socialLoading) {
    return (
      <div className="space-y-6">
        <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <div className="h-4 w-20 bg-subtle rounded mb-4 animate-pulse" />
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-7 w-20 bg-subtle rounded-full animate-pulse" />
            ))}
          </div>
        </div>
        <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <div className="h-4 w-24 bg-subtle rounded mb-4 animate-pulse" />
          {[1, 2, 3].map(i => (
            <div key={i} className="flex gap-3 mb-4">
              <div className="w-6 h-6 rounded-full bg-subtle animate-pulse" />
              <div className="flex-1">
                <div className="h-3.5 w-40 bg-subtle rounded mb-1 animate-pulse" />
                <div className="h-3 w-56 bg-card rounded animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (socialError) {
    return (
      <div className="bg-background rounded-xl p-8 shadow-[0_1px_3px_rgba(0,0,0,0.08)] text-center">
        <p className="text-sm text-muted">Could not load achievements. Try refreshing the page.</p>
      </div>
    );
  }

  const badges: any[] = socialData?.badges || [];
  const milestones: any[] = socialData?.milestones || [];
  const hasBadges = badges.length > 0;
  const hasMilestones = milestones.length > 0;

  if (!hasBadges && !hasMilestones) {
    return (
      <div className="bg-background rounded-xl p-8 shadow-[0_1px_3px_rgba(0,0,0,0.08)] text-center">
        <p className="text-sm text-muted">No achievements yet. Activity on the platform will unlock milestones and badges automatically.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {hasBadges && (
        <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <div className="flex items-center gap-2 mb-4">
            <Crown className="w-4 h-4 text-muted" />
            <span className="text-sm font-semibold text-foreground">Badges</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {badges.map((badge: any) => (
              <span key={badge.id} className="px-3 py-1.5 rounded-full text-xs font-medium text-white" style={{ backgroundColor: badge.color }}>
                {badge.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {hasMilestones && (
        <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
          <div className="flex items-center gap-2 mb-4">
            <Flame className="w-4 h-4 text-muted" />
            <span className="text-sm font-semibold text-foreground">Milestones</span>
          </div>
          <div className="space-y-0">
            {milestones.map((ms: any, i: number) => (
              <div key={ms.id} className="flex gap-3 relative">
                {i < milestones.length - 1 && (
                  <div className="absolute left-[11px] top-8 w-px h-[calc(100%-8px)] bg-border" />
                )}
                <div className="w-6 h-6 rounded-full bg-accent/10 flex items-center justify-center flex-shrink-0 z-10 mt-0.5">
                  <div className="w-2 h-2 rounded-full bg-accent" />
                </div>
                <div className="flex-1 min-w-0 pb-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-foreground">{ms.title}</p>
                    <span className="text-xs text-muted flex-shrink-0">{ms.date}</span>
                  </div>
                  <p className="text-xs text-muted-strong mt-0.5">{ms.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        {[
          { label: "Milestones", value: String(milestones.length) },
          { label: "Badges", value: String(badges.length) },
        ].map(stat => (
          <div key={stat.label} className="bg-background rounded-xl p-4 shadow-[0_1px_3px_rgba(0,0,0,0.08)] text-center">
            <span className="text-lg font-bold text-foreground block">{stat.value}</span>
            <p className="text-xs text-muted">{stat.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Custom Tab Content Display ───

function CustomTabContent({ tab }: { tab: CustomTab }) {
  return (
    <div className="space-y-4">
      <div className="bg-background rounded-xl p-5 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
        <div className="text-[15px] text-body leading-relaxed whitespace-pre-wrap">{tab.content}</div>
      </div>
    </div>
  );
}

// ─── Main Page ───

const BASE_TABS_WITHOUT_ARTICLES = ["Posts", "About", "Social Life", "Achievements"];
const BASE_TABS_WITH_ARTICLES = ["Posts", "Articles", "About", "Social Life", "Achievements"];

export default function UserProfilePage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const rawHandle = params.handle as string;
  const [isCustomDomain, setIsCustomDomain] = useState(false);

  // Determine back URL based on previous route
  const backRoute = searchParams.get('from') || '/';

  const { following, toggleFollow } = useContext(FollowingContext);
  const { isSignedIn, requireGuestAuth, currentUserId, userRole, userProfile } = useContext(AuthContext);
  const { setShowStoryViewer, setStoryViewingUserId } = useContext(StoryContext);

  useEffect(() => {
    const host = window.location.hostname;
    const urlParams = new URLSearchParams(window.location.search);
    const isCustomDomainParam = urlParams.get("_customDomain") === "1";
    const allowedDomains = process.env.NEXT_PUBLIC_ALLOWED_DOMAINS?.split(",") || ["localhost", "localhost:3000", "albizmedia.com", "www.albizmedia.com"];
    const isIP = /^\d+\.\d+\.\d+\.\d+$/.test(host);
    const isNativeApp = typeof (window as any).Capacitor !== 'undefined';
    const isCustom = (!allowedDomains.includes(host) && !allowedDomains.includes(window.location.host) && !host.endsWith(".vercel.app") && !isIP && !isNativeApp) || isCustomDomainParam;
    
    setIsCustomDomain(isSignedIn ? false : isCustom);
  }, [isSignedIn]);

  const handle = rawHandle === "profile" ? (userProfile?.handle || rawHandle) : rawHandle;

  const [isEditing, setIsEditing] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [saving, setSaving] = useState(false);
  const [dbProfile, setDbProfile] = useState<any>(null);
  const [dbLoading, setDbLoading] = useState(true);
  const [followersModal, setFollowersModal] = useState<"followers" | "following" | null>(null);
  const [viewingHighlight, setViewingHighlight] = useState<number | null>(null);
  const [realStats, setRealStats] = useState<{ followers: number; following: number; posts: number } | null>(null);
  const [socialData, setSocialData] = useState<any>(null);
  const [socialLoading, setSocialLoading] = useState(false);
  const [socialError, setSocialError] = useState(false);
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [initialFollowingSize, setInitialFollowingSize] = useState<number | null>(null);
  const [initialIsFollowing, setInitialIsFollowing] = useState<boolean | null>(null);
  const [isBlockedByMe, setIsBlockedByMe] = useState(false);
  const [realHasStory, setRealHasStory] = useState(false);
  const [showCircleUpgrade, setShowCircleUpgrade] = useState(false);
  const [showCircleUpgradeSuccess, setShowCircleUpgradeSuccess] = useState(false);
  const [circleUpgradeLoading, setCircleUpgradeLoading] = useState(false);
  const [editState, setEditState] = useState<EditState>({
    name: "", handle: "", title: "", bio: "", location: "", country: "", district: "", city: "", pincode: "", website: "",
    avatar: "", coverPhoto: "",
    experience: [], education: [], skills: [], interests: [], customTabs: [],
    highlights: [],
  });

  const [showAvatarOptions, setShowAvatarOptions] = useState(false);
  const [showAvatarViewer, setShowAvatarViewer] = useState(false);
  const [avatarCropSrc, setAvatarCropSrc] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const handleAvatarOptionSelect = async (option: "view" | "camera" | "gallery") => {
    setShowAvatarOptions(false);
    if (option === "view") {
      setShowAvatarViewer(true);
      return;
    }

    if (isNative) {
      try {
        const image = await CapacitorCamera.getPhoto({
          quality: 90,
          allowEditing: true,
          resultType: CameraResultType.Uri,
          source: option === "camera" ? CameraSource.Camera : CameraSource.Photos,
        });

        if (image.webPath) {
          const response = await fetch(image.webPath);
          const blob = await response.blob();
          await handleAvatarCropComplete(blob);
        }
      } catch (err) {
        console.error("Native camera/gallery cancelled or failed:", err);
      }
    } else {
      if (option === "camera") cameraInputRef.current?.click();
      if (option === "gallery") galleryInputRef.current?.click();
    }
  };

  const onAvatarFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setAvatarCropSrc(URL.createObjectURL(file));
    }
    e.target.value = '';
  };

  const handleAvatarCropComplete = async (blob: Blob) => {
    try {
      const file = new File([blob], "avatar.jpg", { type: "image/jpeg" });
      if (isEditing) {
        const preview = URL.createObjectURL(file);
        setEditState({ ...editState, avatar: preview });
        const result = await api.uploadFile(file, dbProfile?.id || user.id, "avatar");
        setEditState({ ...editState, avatar: result.url });
      } else {
        const uploadRes = await api.uploadAvatar(file);
        if (uploadRes.url) {
          await api.updateAvatar(uploadRes.url);
          await showToast("Profile picture updated successfully!");
          setDbProfile((prev: any) => ({ ...prev, avatar: uploadRes.url }));
        }
      }
    } catch (err) {
      console.error("Avatar crop save failed:", err);
    }
  };

  const handleCircleUpgrade = async (formData: FormData) => {
    setCircleUpgradeLoading(true);
    try {
      formData.append('userId', currentUserId?.toString() || '');

      const response = await fetch('/api/circle-upgrade', {
        method: 'POST',
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        const error: any = new Error(result.message || 'Failed to submit upgrade request');
        if (result.fieldErrors) {
          error.fieldErrors = result.fieldErrors;
        }
        throw error;
      }

      setShowCircleUpgrade(false);
      setShowCircleUpgradeSuccess(true);
      window.dispatchEvent(new Event(CIRCLE_REQUESTED_EVENT));
    } catch (error: any) {
      console.error('Circle upgrade error:', error);
      // Re-throw so the form component can display the field-specific / submission error
      throw error;
    } finally {
      setCircleUpgradeLoading(false);
    }
  };

  // Fetch profile from DB (skip reserved paths)
  const reservedPaths = ["login", "signup", "settings", "messages", "admin", "api", "explore", "saved", "notifications", "analytics", "uploader", "uploaders"];
  useEffect(() => {
    if (reservedPaths.includes(handle)) return;
    setDbLoading(true);
    api.getUserProfile(handle)
      .then(data => setDbProfile(data))
      .catch(() => { })
      .finally(() => setDbLoading(false));
  }, [handle]);

  // Find user: local static data first, then DB profile
  const isCircle = userRole === "CIRCLE" || userRole === "ADMIN";
  const localUser = users.find(u => u.handle === handle);
  const user = localUser || (dbProfile ? {
    id: dbProfile.id, name: dbProfile.name, handle: dbProfile.handle,
    title: dbProfile.title, avatar: dbProfile.avatar, verified: dbProfile.verified,
    isPremium: dbProfile.isPremium, hasStory: dbProfile.hasStory, role: dbProfile.role,
    createdAt: dbProfile.createdAt,
  } as any : null);

  // Fetch real stats from DB
  useEffect(() => {
    if (user?.id) {
      api.getUserStats(user.id).then(stats => {
        setRealStats(stats);
      }).catch(() => { });

      // Check real story status from DB
      api.getStories(user.id).then((data: any) => {
        const count = (data.storyUsers || []).reduce((s: number, su: any) => s + su.stories.length, 0);
        setRealHasStory(count > 0);
      }).catch(() => { });
      if (currentUserId && user.id !== currentUserId) {
        api.getBlockedUsers(currentUserId).then(list => {
          setIsBlockedByMe(list.some((b: any) => b.blockedId === user.id));
        }).catch(() => { });
      }
    }
  }, [user?.id, currentUserId]);

  useEffect(() => {
    if (initialFollowingSize === null && following.size > 0) {
      setInitialFollowingSize(following.size);
    }
    if (initialIsFollowing === null && user?.id) {
      setInitialIsFollowing(following.has(Number(user.id)));
    }
  }, [following.size, user?.id, initialFollowingSize, initialIsFollowing]);

  const adjustedRealStats = useMemo(() => {
    if (!realStats || initialIsFollowing === null || initialFollowingSize === null || !user) return realStats;
    const isOwnProfile = user.id === currentUserId;
    const currentlyFollowing = following.has(user.id);

    let followerDelta = 0;
    if (!isOwnProfile) {
      if (currentlyFollowing && !initialIsFollowing) followerDelta = 1;
      if (!currentlyFollowing && initialIsFollowing) followerDelta = -1;
    }

    let followingDelta = 0;
    if (isOwnProfile) {
      followingDelta = following.size - initialFollowingSize;
    }

    return {
      ...realStats,
      followers: Math.max(0, realStats.followers + followerDelta),
      following: Math.max(0, realStats.following + followingDelta),
    };
  }, [realStats, following, initialIsFollowing, initialFollowingSize, currentUserId, user]);

  const isRealOrCircleUser = user?.role === "CIRCLE" || user?.role === "ADMIN" || user?.role === "AUTHOR" || Boolean(dbProfile) || !users.some(u => u.id === user?.id);
  const profile = useMemo(() => user?.id ? generateProfileData(user.id, isRealOrCircleUser) : null, [user?.id, isRealOrCircleUser]) as ReturnType<typeof generateProfileData>;

  // Declare baseTabs early so it's available before any early returns
  const showArticlesTab = user?.role === "CIRCLE" || user?.role === "AUTHOR" || user?.role === "ADMIN";
  const baseTabs = showArticlesTab ? BASE_TABS_WITH_ARTICLES : BASE_TABS_WITHOUT_ARTICLES;

  // Lazy-load social + analytics data when Social Life or Achievements tab is active
  const activeTabName = baseTabs[activeTab] || "";
  useEffect(() => {
    if (!user?.id) return;
    if (activeTabName !== "Social Life" && activeTabName !== "Achievements") return;
    if (!socialData && !socialLoading) {
      setSocialLoading(true);
      setSocialError(false);
      api.getProfileSocial(user.id)
        .then(data => { setSocialData(data); setSocialLoading(false); })
        .catch(() => { setSocialError(true); setSocialLoading(false); });
    }
    if (!analyticsData && !analyticsLoading) {
      setAnalyticsLoading(true);
      api.getProfileAnalytics(user.id)
        .then(data => { setAnalyticsData(data); setAnalyticsLoading(false); })
        .catch(() => setAnalyticsLoading(false));
    }
  }, [user?.id, activeTabName]);

  // Show loading spinner while DB is still fetching (only if no local match)
  if (!user && dbLoading) {
    return (
      <main className="flex-1 min-w-0 bg-background overflow-y-auto flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
      </main>
    );
  }

  if (!user) {
    return (
      <>
        <main className="flex-1 min-w-0 px-4 sm:px-6 bg-background overflow-y-auto flex items-center justify-center py-20">
          <div className="text-center">
            <p className="text-muted">User not found</p>
            {!isCustomDomain && (
              <Link href="/" className="text-accent text-sm font-medium mt-2 inline-block hover:underline">Back to feed</Link>
            )}
          </div>
        </main>
        {!isCustomDomain && <RightSidebar />}
      </>
    );
  }

  // Show blocked state
  if (isBlockedByMe && !isCustomDomain) {
    return (
      <>
        <main className="flex-1 min-w-0 px-4 sm:px-6 bg-background overflow-y-auto flex items-center justify-center py-20">
          <div className="text-center max-w-sm">
            <div className="w-16 h-16 rounded-full bg-card flex items-center justify-center mx-auto mb-4">
              <Shield className="w-8 h-8 text-muted" />
            </div>
            <p className="text-lg font-semibold text-foreground mb-1">@{user.handle} is blocked</p>
            <p className="text-sm text-muted mb-4">You won&apos;t see their posts, stories, or profile. You can unblock them in Settings &gt; Privacy &amp; Safety.</p>
            <div className="flex gap-2 justify-center">
              <Link href="/" className="px-4 py-2 text-sm font-medium rounded-full border border-border text-muted-strong hover:bg-surface-raised transition-colors">Back to feed</Link>
              <button
                onClick={async () => {
                  await api.unblockUser(currentUserId, user.id).catch(() => { });
                  setIsBlockedByMe(false);
                }}
                className="px-4 py-2 text-sm font-medium rounded-full bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors"
              >
                Unblock
              </button>
            </div>
          </div>
        </main>
        <RightSidebar />
      </>
    );
  }

  const isOwnProfile = user.id === currentUserId && !isCustomDomain;
  const isFollowing = following.has(Number(user.id));

  // Display values: DB > generated defaults
  const db = dbProfile;
  const displayName = db?.name || user.name;
  const displayTitle = db?.title || user.title;

  // Construct location from structured fields if available - Only State and Country
  const structuredLocation = [db?.district, db?.country].filter(Boolean).join(", ");
  const displayLocation = structuredLocation || db?.location?.trim() || "";

  const displayWebsite = db?.website?.trim() ? db.website : "";
  const displayBio = db?.bio?.trim() ? db.bio : "";
  const displayAvatar = db?.avatar || user.avatar;
  const displayCover = db?.coverPhoto || "";
  const displayExperience = db?.experience?.length ? db.experience : profile.experience;
  const displayEducation = db?.education?.length ? db.education : profile.education;
  const displaySkills = db?.skills?.length ? db.skills : profile.skills;
  const displayInterests = db?.interests?.length ? db.interests : profile.interests;
  const customTabs = db?.customTabs?.length ? db.customTabs : [];
  const displayHighlights = db?.highlights?.length ? db.highlights : profile.highlights;

  const allTabs = [...baseTabs, ...customTabs.filter((t: any) => t.title?.trim()).map((t: any) => t.title)];

  const handleFollow = () => {
    if (!isSignedIn) { requireGuestAuth("follow", () => toggleFollow(user.id)); return; }
    toggleFollow(user.id);
  };

  const handleStartEdit = () => {
    // Get CircleUpgradeRequest data as fallback for empty fields
    const upgrade = db?.circleUpgradeRequest;
    const upgradeTitle = upgrade?.professionalTitle || "";
    const upgradeLocation = upgrade?.location || "";
    const upgradeCountry = upgrade?.country || "";
    const upgradeDistrict = upgrade?.district || "";
    const upgradeCity = upgrade?.city || "";
    const upgradePincode = upgrade?.pincode || "";
    const upgradeWebsite = upgrade?.website || "";
    const upgradeBio = upgrade?.bio || "";

    setEditState({
      name: displayName,
      handle: db?.handle || user.handle,
      title: displayTitle || upgradeTitle,
      bio: displayBio || upgradeBio,
      location: displayLocation || upgradeLocation,
      country: db?.country || upgradeCountry || "",
      district: db?.district || upgradeDistrict || "",
      city: db?.city || upgradeCity || "",
      pincode: db?.pincode || upgradePincode || "",
      website: displayWebsite || upgradeWebsite,
      avatar: displayAvatar,
      coverPhoto: displayCover,
      experience: JSON.parse(JSON.stringify(displayExperience)),
      education: JSON.parse(JSON.stringify(displayEducation)),
      skills: [...displaySkills],
      interests: [...displayInterests],
      customTabs: JSON.parse(JSON.stringify(customTabs)),
      highlights: JSON.parse(JSON.stringify(displayHighlights)),
    });
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    setSaving(true);
    try {
      const currentHandle = db?.handle || user.handle;
      const result = await api.updateUserProfile(currentHandle, {
        requestingUserId: currentUserId,
        name: editState.name,
        handle: editState.handle,
        title: editState.title,
        bio: editState.bio,
        location: editState.location,
        country: editState.country,
        district: editState.district,
        city: editState.city,
        pincode: editState.pincode,
        website: editState.website,
        avatar: editState.avatar,
        coverPhoto: editState.coverPhoto,
        experience: editState.experience,
        education: editState.education,
        skills: editState.skills,
        interests: editState.interests,
        customTabs: editState.customTabs,
        highlights: editState.highlights,
      });

      setIsEditing(false);
      await showToast("Profile details updated successfully!");

      // Refresh from DB
      const newHandle = result.handle || editState.handle;
      const refreshed = await api.getUserProfile(newHandle);
      setDbProfile(refreshed);

      const newAllTabs = [...baseTabs, ...(editState.customTabs || []).filter(t => t.title.trim()).map(t => t.title)];
      if (activeTab >= newAllTabs.length) setActiveTab(0);

      // Navigate to new handle URL if it changed
      if (newHandle !== handle) {
        router.replace(`/${newHandle}`);
        return; // router.replace will remount with the new handle
      }
    } catch (err) {
      console.error("Save failed:", err);
      setIsEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
  };

  const tabContent = () => {
    const profileWithOverrides = {
      ...profile,
      bio: displayBio,
      experience: displayExperience,
      education: displayEducation,
      skills: displaySkills,
      interests: displayInterests,
    };

    const tabName = baseTabs[activeTab];
    if (tabName === "Posts") return <PostsTab user={user} profile={profile} />;
    if (tabName === "Articles") return <ArticlesTab user={user} isOwnProfile={isOwnProfile} />;
    if (tabName === "About") return <AboutTab profile={profileWithOverrides} />;
    if (tabName === "Social Life") return <SocialLifeTab realStats={adjustedRealStats} socialData={socialData} socialLoading={socialLoading} socialError={socialError} analyticsData={analyticsData} analyticsLoading={analyticsLoading} isOwnProfile={isOwnProfile} />;
    if (tabName === "Achievements") return <AchievementsTab socialData={socialData} socialLoading={socialLoading} socialError={socialError} />;

    const customTabIndex = activeTab - baseTabs.length;
    const visibleCustomTabs = customTabs.filter((t: any) => t.title?.trim());
    if (customTabIndex >= 0 && customTabIndex < visibleCustomTabs.length) {
      return <CustomTabContent tab={visibleCustomTabs[customTabIndex]} />;
    }

    return <PostsTab user={user} profile={profile} />;
  };

  return (
    <>
      <main className="flex-1 min-w-0 bg-background overflow-y-auto">
        {!isCustomDomain && (
          <div className="sticky top-0 z-30 bg-background/95 backdrop-blur-sm border-b border-subtle px-4 sm:px-6 py-2 md:py-3 flex items-center justify-between">
            <Link href={backRoute} className="p-2 -ml-2 hover:bg-card rounded-lg transition-colors inline-flex items-center gap-2">
              <ArrowLeft className="w-5 h-5" />
              <span className="text-sm font-medium">Back</span>
            </Link>
          </div>
        )}

        {/* Banner image for Circle/Author users or custom domains */}
        {(isCustomDomain || user.role === "CIRCLE" || user.role === "ADMIN" || user.role === "AUTHOR") && (
          <ProfileHeader
            user={user}
            profile={profile}
            isEditing={isEditing}
            editState={isEditing ? editState : undefined}
            setEditState={isEditing ? setEditState : undefined}
            displayAvatar={!isEditing ? displayAvatar : undefined}
            displayCover={!isEditing ? (displayCover || undefined) : undefined}
            hasActiveStory={realHasStory}
            onAvatarClick={() => {
              if (isOwnProfile || isEditing) {
                setShowAvatarOptions(true);
              } else if (realHasStory) {
                setStoryViewingUserId(user.id);
                setShowStoryViewer(true);
              } else if (displayAvatar) {
                setShowAvatarViewer(true);
              }
            }}
            isOwnProfile={isOwnProfile}
            onCoverUpdate={async (url: string) => {
              try {
                await api.updateUserProfile(db?.handle || user.handle, {
                  requestingUserId: currentUserId,
                  coverPhoto: url
                });
              } catch (err) {
                console.error("Direct cover update failed:", err);
              }
            }}
          />
        )}

        {isEditing ? (
          <EditProfileInline
            user={user}
            profile={profile}
            editState={editState}
            setEditState={setEditState}
            onSave={handleSaveEdit}
            onCancel={handleCancelEdit}
          />
        ) : (
          <>
            {/* UserInfoSection for Circle/Author/Admin users or custom domains */}
            {(isCustomDomain || user.role === "CIRCLE" || user.role === "ADMIN" || user.role === "AUTHOR") && (
              <UserInfoSection
                user={user}
                profile={profile}
                isFollowing={isFollowing}
                onFollow={handleFollow}
                isOwnProfile={isOwnProfile}
                onEditProfile={handleStartEdit}
                displayName={displayName}
                displayTitle={displayTitle}
                displayLocation={displayLocation}
                displayWebsite={displayWebsite}
                isCustomDomain={isCustomDomain}
                onShowFollowers={setFollowersModal}
                realStats={adjustedRealStats}
              />
            )}

            {/* Normal user profile enhancements - upload profile picture with overlay button */}
            {(!isCustomDomain && (user.role === "NORMAL" || !user.role || (user.role !== "CIRCLE" && user.role !== "ADMIN" && user.role !== "AUTHOR"))) && (
              <div className="px-4 md:px-8 pt-6 md:pt-8 pb-4 md:pb-6">
                <div className="flex flex-col items-center mb-6 md:mb-8">
                  <div className="relative mb-3 md:mb-4">
                    <div className={`w-24 h-24 md:w-32 md:h-32 rounded-full overflow-hidden ring-2 ring-border ring-offset-2 ring-offset-white ${isOwnProfile ? 'cursor-pointer' : ''}`} onClick={() => isOwnProfile && setShowAvatarOptions(true)}>
                      <Avatar
                        src={displayAvatar}
                        name={displayName}
                        alt={displayName}
                        size={128}
                        className="!w-full !h-full"
                      />
                    </div>
                    {isOwnProfile && (
                      <button
                        onClick={() => setShowAvatarOptions(true)}
                        className="absolute bottom-0 right-0 w-8 h-8 md:w-10 md:h-10 bg-accent-strong rounded-full flex items-center justify-center text-white shadow-lg hover:bg-accent-strong-hover transition-colors"
                      >
                        <ImagePlus className="w-4 h-4 md:w-5 md:h-5" />
                      </button>
                    )}
                  </div>
                  <h2 className="text-xl md:text-2xl font-semibold text-foreground">{displayName}</h2>
                </div>

                {isOwnProfile && (
                  <div className="max-w-md mx-auto space-y-4">
                    <div className="w-full bg-gradient-to-r from-[#CBCBCB] to-[#D3D3D3] rounded-xl p-4 text-black">
                      <p className="text-sm font-semibold mb-1 text-black">Unlock messaging, analytics, and more</p>
                      <p className="text-xs opacity-90">Get access to premium features</p>
                    </div>

                    <UpgradeUnlessPending>
                      <button
                        onClick={() => setShowCircleUpgrade(true)}
                        className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-accent-strong rounded-xl text-sm font-medium text-white hover:bg-accent-strong-hover transition-colors"
                      >
                        <Crown className="w-4 h-4" />
                        Upgrade to Circle
                      </button>
                    </UpgradeUnlessPending>
                  </div>
                )}
              </div>
            )}

            {/* Suggested Profiles for normal users on their own profile */}
            {(user.role === "NORMAL" || !user.role || (user.role !== "CIRCLE" && user.role !== "ADMIN" && user.role !== "AUTHOR")) && (
              <div className="px-4 md:px-8 pb-8">
                <SuggestedProfiles pathname={pathname} />
              </div>
            )}

            {/* Profile activity sections - available for CIRCLE/ADMIN/AUTHOR users or custom domains */}
            {(isCustomDomain || user.role === "CIRCLE" || user.role === "ADMIN" || user.role === "AUTHOR") && (
              <>
                <HighlightsRow
                  highlights={displayHighlights}
                  onViewHighlight={setViewingHighlight}
                  isOwnProfile={isOwnProfile}
                  onAddHighlight={handleStartEdit}
                />

                <div className="border-b border-border">
                  <div className="px-4 md:px-8 flex gap-1 overflow-x-auto">
                    {allTabs.map((tab, i) => (
                      <button
                        key={`${tab}-${i}`}
                        onClick={() => setActiveTab(i)}
                        className={`px-3 md:px-4 py-2.5 md:py-3 text-[13px] md:text-sm font-medium whitespace-nowrap transition-colors relative ${i === activeTab ? "text-accent" : "text-muted hover:text-foreground"
                          }`}
                      >
                        {tab}
                        {i === activeTab && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-accent" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex gap-6 px-4 md:px-8 py-4">
                  <div className="flex-1 min-w-0 space-y-4">
                    {tabContent()}
                  </div>
                  <ProfileRightSidebar experience={displayExperience} />
                </div>
              </>
            )}
          </>
        )}

        {isCustomDomain && (db?.showBranding !== false) && (
          <div className="sticky bottom-0 bg-background/95 backdrop-blur-sm border-t border-subtle px-4 py-2.5 flex items-center justify-center gap-2">
            <AlbizLogo size={16} />
            <span className="text-xs text-muted">Powered by</span>
            <a href="https://albizmedia.com" target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-muted-strong hover:text-accent transition-colors">
              Albiz Media
            </a>
          </div>
        )}
      </main>

      {/* Followers/Following Modal */}
      {followersModal && (
        <FollowersModal userId={user.id} type={followersModal} onClose={() => setFollowersModal(null)} />
      )}

      {/* Highlight Viewer */}
      {viewingHighlight !== null && (
        <HighlightViewer
          highlights={displayHighlights}
          startIndex={viewingHighlight}
          onClose={() => setViewingHighlight(null)}
        />
      )}

      {/* Circle Upgrade Modal */}
      {showCircleUpgrade && (
        <CircleUpgradeForm
          onSubmit={handleCircleUpgrade}
          loading={circleUpgradeLoading}
          onClose={() => setShowCircleUpgrade(false)}
          initialData={{
            fullName: displayName,
            professionalTitle: displayTitle,
            country: db?.country || "",
            district: db?.district || "",
            city: db?.city || "",
            pincode: db?.pincode || "",
            website: displayWebsite,
            bio: displayBio
          }}
        />
      )}

      {/* Circle Upgrade Success Modal */}
      {showCircleUpgradeSuccess && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowCircleUpgradeSuccess(false)} />
          <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden animate-scale-in">
            <div className="px-8 pt-8 pb-6 text-center">
              <div className="w-16 h-16 bg-[#22c55e]/10 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-[#22c55e]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h2 className="text-xl font-bold text-foreground mb-2">Upgrade Request Submitted!</h2>
              <p className="text-sm text-muted mb-6">
                Your Circle upgrade request has been submitted successfully. You'll receive an email confirmation shortly.
              </p>
              <button
                onClick={() => setShowCircleUpgradeSuccess(false)}
                className="w-full py-2.5 rounded-xl bg-[#22c55e] text-white font-medium hover:bg-[#16a34a] transition-colors cursor-pointer"
              >
                Got it!
              </button>
            </div>
          </div>
        </div>
      )}

      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onAvatarFileChange} />
      <input ref={galleryInputRef} type="file" accept="image/*" className="hidden" onChange={onAvatarFileChange} />

      <AvatarOptionsModal
        isOpen={showAvatarOptions}
        onClose={() => setShowAvatarOptions(false)}
        hasAvatar={!!displayAvatar}
        onOptionSelect={handleAvatarOptionSelect}
      />

      <AvatarCropModal
        isOpen={!!avatarCropSrc}
        imageSrc={avatarCropSrc}
        onClose={() => setAvatarCropSrc(null)}
        onCropComplete={handleAvatarCropComplete}
      />

      {showAvatarViewer && displayAvatar && (
        <div className="fixed inset-0 z-[110] bg-black/90 flex flex-col items-center justify-center p-4">
          <button onClick={() => setShowAvatarViewer(false)} className="absolute top-4 right-4 p-2 text-white hover:bg-white/10 rounded-full transition-colors">
            <X className="w-6 h-6" />
          </button>
          <div className="relative w-full max-w-lg aspect-square">
            <Image src={displayAvatar} alt="Profile Picture" fill sizes="(max-width: 768px) 100vw, 512px" className="object-contain" unoptimized />
          </div>
        </div>
      )}
    </>
  );
}
