"use client";

import { useState, useContext, useEffect } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Avatar } from "@/app/components/Avatar";
import Link from "next/link";
import { Search, ChevronDown, LogOut, Check, ChevronRight, ChevronLeft, Globe, Copy, ExternalLink, Loader2, Trash2, ArrowRight, Shield, X, Link2, MessageSquare, Eye, EyeOff, Sparkles, Laptop, Briefcase, Bot, Rocket, TrendingUp, Palette, Megaphone, FlaskConical, Heart, Film, Trophy, Landmark, Lock, RefreshCw, AlertTriangle } from "lucide-react";
import OnboardModal from "@/app/components/OnboardModal";
import { AuthContext } from "@/app/lib/contexts";
import { settingsTabs, languageRegion as fallbackLang, quickSnapshot, newsAuthors, domainConfig } from "@/app/lib/data";
import { api } from "@/app/lib/api";
import { trackerEnabled } from "@/app/lib/tracker";
import { ThemeToggle } from "@/app/components/ThemeToggle";
import { AlbizLogo, VerifiedBadge, RecentStories, SuggestedProfiles, AdCard } from "@/app/lib/shared-components";
import { EMAIL_TEMPLATES } from "@/app/lib/email-templates";
import { showToast, copyToClipboard as sysCopyToClipboard } from "@/app/lib/capacitor";
import { usePushNotifications } from "@/app/lib/use-push-notifications";
import { currencyFlag } from "@/app/lib/currency";

const topicIcons: Record<string, React.ComponentType<{ className?: string }>> = {
  tech: Laptop,
  business: Briefcase,
  ai: Bot,
  startups: Rocket,
  finance: TrendingUp,
  crypto: TrendingUp,
  science: FlaskConical,
  politics: Landmark,
};

function PersonalizationTab() {
  const pathname = usePathname();
  const { currentUserId } = useContext(AuthContext);
  const [showOnboard, setShowOnboard] = useState(false);
  const [availableTopics, setAvailableTopics] = useState<any[]>([]);
  const [selectedTopics, setSelectedTopics] = useState<Set<string>>(new Set());
  const [suggestedUsers, setSuggestedUsers] = useState<any[]>([]);
  const [followingIds, setFollowingIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = () => {
      if (currentUserId) {
        Promise.all([
          fetch("/api/topics").then(res => res.json()),
          fetch(`/api/interests?userId=${currentUserId}`).then(res => res.json()),
          fetch(`/api/users/suggested?currentUserId=${currentUserId}`).then(res => res.json()),
          api.getFollowing(currentUserId)
        ]).then(([topics, interests, suggested, following]) => {
          setAvailableTopics(topics);
          setSelectedTopics(new Set(interests));
          setSuggestedUsers(suggested);
          setFollowingIds(new Set(following));
          setLoading(false);
        }).catch(err => {
          console.error("Failed to fetch personalization data:", err);
          setLoading(false);
        });
      }
    };

    fetchData();
  }, [currentUserId]);

  const toggleTopic = async (topicId: string) => {
    if (!currentUserId) return;
    const next = new Set(selectedTopics);
    if (next.has(topicId)) next.delete(topicId);
    else next.add(topicId);
    setSelectedTopics(next);

    try {
      await fetch("/api/interests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: currentUserId, interests: Array.from(next) }),
      });
      window.dispatchEvent(new CustomEvent("albiz-interests-updated"));
    } catch (err) {
      console.error("Failed to save interest:", err);
    }
  };

  const toggleFollow = async (userId: number) => {
    if (!currentUserId) return;
    const isFollowing = followingIds.has(userId);
    setFollowingIds(prev => {
      const next = new Set(prev);
      if (isFollowing) next.delete(userId);
      else next.add(userId);
      return next;
    });

    try {
      if (isFollowing) {
        await api.unfollow(currentUserId, userId);
      } else {
        await api.follow(currentUserId, userId);
      }
      window.dispatchEvent(new CustomEvent("albiz-interests-updated"));
    } catch (err) {
      console.error("Follow action failed:", err);
      // UX-38: put the toggle back where it was and say something, rather
      // than leaving the row showing a follow that did not happen.
      setFollowingIds(prev => {
        const reverted = new Set(prev);
        if (isFollowing) reverted.add(userId);
        else reverted.delete(userId);
        return reverted;
      });
      const status = (err as { status?: number } | null)?.status;
      showToast(
        status === 429 && err instanceof Error && err.message
          ? err.message
          : isFollowing
            ? "Could not unfollow. Please try again."
            : "Could not follow. Please try again."
      );
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 space-y-4">
        <Loader2 className="w-8 h-8 text-accent animate-spin" />
        <p className="text-sm text-muted">Loading your preferences...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* UX-22: the audit asked for the theme control to live in this tab. */}
      <ThemeToggle />

      {/* Onboarding Suggestions */}
      <div className="rounded-xl border border-border overflow-hidden bg-gradient-to-r from-accent/5 to-transparent">
        <div className="px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-accent" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Guided Experience</p>
              <p className="text-xs text-muted">Run the onboarding wizard to quickly set up your feed</p>
            </div>
          </div>
          <button
            onClick={() => setShowOnboard(true)}
            className="px-4 py-2 text-sm font-medium text-accent hover:text-white hover:bg-accent-strong rounded-full border border-accent transition-all"
          >
            Start
          </button>
        </div>
      </div>

      {showOnboard && <OnboardModal isOpen={showOnboard} onClose={() => setShowOnboard(false)} />}

      {/* Interests */}
      <div className="space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Topics you follow</h3>
          <p className="text-xs text-muted">Content from these topics will be prioritized in your feed.</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {availableTopics.map((topic) => {
            const isSelected = selectedTopics.has(topic.id);
            const IconComponent = topicIcons[topic.id];
            return (
              <button
                key={topic.id}
                onClick={() => toggleTopic(topic.id)}
                className={`flex items-center gap-3 p-3 rounded-xl border transition-all ${isSelected
                  ? "border-accent bg-accent/5"
                  : "border-border bg-background hover:border-border-strong hover:bg-surface-raised"
                  }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${isSelected ? "bg-accent/10" : "bg-card"}`}>
                  {IconComponent ? (
                    <IconComponent className={`w-4 h-4 ${isSelected ? "text-accent" : "text-muted"}`} />
                  ) : (
                    <Sparkles className={`w-4 h-4 ${isSelected ? "text-accent" : "text-muted"}`} />
                  )}
                </div>
                <span className={`text-xs font-medium ${isSelected ? "text-accent" : "text-foreground"}`}>{topic.label}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-accent ml-auto" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Suggested Users */}
      <div className="rounded-xl border border-border overflow-hidden bg-background">
        <div className="px-4 py-3 border-b border-border bg-surface-raised">
          <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Suggested for you</p>
        </div>
        <div className="divide-y divide-subtle">
          {suggestedUsers.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted">No suggestions at the moment.</div>
          ) : (
            suggestedUsers.map((user) => {
              const isFollowing = followingIds.has(user.id);
              return (
                <div key={user.id} className="flex items-center gap-3 px-4 py-4">
                  <Link href={`/${user.handle}?from=${encodeURIComponent(pathname)}`} className="flex-shrink-0">
                    <Avatar src={user.avatar} name={user.name} size={40} className="ring-1 ring-border" />
                  </Link>
                  <div className="flex-1 min-w-0">
                    <Link href={`/${user.handle}?from=${encodeURIComponent(pathname)}`} className="flex items-center gap-1 hover:underline">
                      <span className="text-sm font-semibold text-foreground truncate">{user.name}</span>
                      {user.verified && <VerifiedBadge className="scale-75" />}
                    </Link>
                    <span className="text-xs text-muted truncate block">{user.title}</span>
                  </div>
                  <button
                    onClick={() => toggleFollow(user.id)}
                    className={`px-4 py-1.5 text-xs font-semibold rounded-full transition-all ${isFollowing
                      ? "bg-card text-foreground border border-border hover:bg-card-hover"
                      : "bg-accent-strong text-white hover:bg-accent-strong-hover"
                      }`}
                  >
                    {isFollowing ? "Following" : "Follow"}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

const DOMAIN_STATUS_META: Record<string, { label: string; dot: string; bg: string; text: string; pulse?: boolean }> = {
  PENDING:          { label: "Pending DNS verification",             dot: "#f59e0b", bg: "#f59e0b0d", text: "#92400e" },
  DNS_VERIFYING:    { label: "Checking your DNS records…",           dot: "#3b82f6", bg: "#3b82f60d", text: "#1d4ed8", pulse: true },
  DNS_VERIFIED:     { label: "DNS verified — setting up HTTPS…",     dot: "#3b82f6", bg: "#3b82f60d", text: "#1d4ed8", pulse: true },
  SSL_PROVISIONING: { label: "Provisioning your SSL certificate…",   dot: "#3b82f6", bg: "#3b82f60d", text: "#1d4ed8", pulse: true },
  ACTIVE:           { label: "Domain verified and active",           dot: "#22c55e", bg: "#22c55e0d", text: "#15803d" },
  FAILED:           { label: "Verification failed",                  dot: "#F44444", bg: "#F444440d", text: "#b91c1c" },
  DISABLED:         { label: "Domain disabled",                      dot: "#737373", bg: "#7373730d", text: "#525252" },
};

function ProfileCircleTab({ userId, currentUser }: { userId: number; currentUser: { name: string; handle: string; title: string; avatar: string } | null }) {
  const [domain, setDomain] = useState("");
  const [domainStatus, setDomainStatus] = useState("PENDING");
  const [domainToken, setDomainToken] = useState<string | null>(null);
  const [verificationRecordHost, setVerificationRecordHost] = useState<string | null>(null);
  const [failureReason, setFailureReason] = useState<string | null>(null);
  const [inputDomain, setInputDomain] = useState("");
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [showBranding, setShowBranding] = useState(true);

  const applyDomainData = (data: {
    domain?: string; domainStatus?: string; domainToken?: string | null;
    verificationRecordHost?: string | null; failureReason?: string | null; showBranding?: boolean;
  }) => {
    setDomain(data.domain || "");
    setDomainStatus(data.domainStatus || "PENDING");
    setDomainToken(data.domainToken ?? null);
    setVerificationRecordHost(data.verificationRecordHost ?? null);
    setFailureReason(data.failureReason ?? null);
    if (data.showBranding !== undefined) setShowBranding(data.showBranding);
    if (data.domain) setInputDomain(data.domain);
  };

  useEffect(() => {
    api.getDomain(userId).then(applyDomainData).catch(() => { });
  }, [userId]);

  const toggleBranding = () => {
    const next = !showBranding;
    setShowBranding(next);
    api.updateBranding(userId, next).catch(() => setShowBranding(!next));
  };

  const handleSave = async () => {
    if (!inputDomain.trim()) return;
    setSaving(true);
    setError("");
    try {
      const data = await api.setDomain(userId, inputDomain.trim());
      if (data.error) { setError(data.error); return; }
      applyDomainData(data);
    } catch { setError("Couldn't save that domain. Please try again."); }
    finally { setSaving(false); }
  };

  const handleVerify = async () => {
    setVerifying(true);
    setError("");
    try {
      const data = await api.verifyDomain(userId);
      if (data.error) { setError(data.error); return; }
      setDomainStatus(data.domainStatus);
      setFailureReason(data.failureReason ?? null);
    } catch { setError("Couldn't verify right now. Please try again."); }
    finally { setVerifying(false); }
  };

  const handleRemove = async () => {
    setRemoving(true);
    try {
      await api.removeDomain(userId);
      setDomain("");
      setDomainStatus("PENDING");
      setDomainToken(null);
      setVerificationRecordHost(null);
      setFailureReason(null);
      setInputDomain("");
    } catch { setError("Couldn't remove the domain. Please try again."); }
    finally { setRemoving(false); setShowRemoveConfirm(false); }
  };

  const copyToClipboard = (text: string, label: string) => {
    sysCopyToClipboard(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 2000);
  };

  const handle = currentUser?.handle || "you";
  const hasDomain = domain.length > 0;
  const isActive = domainStatus === "ACTIVE";
  const isPending = domainStatus === "PENDING";
  const isFailed = domainStatus === "FAILED";
  const isDisabled = domainStatus === "DISABLED";
  const isInProgress = domainStatus === "DNS_VERIFYING" || domainStatus === "DNS_VERIFIED" || domainStatus === "SSL_PROVISIONING";
  const canEditInput = !hasDomain || isPending || isFailed || isDisabled;
  const canConnect = !hasDomain;
  const canVerify = hasDomain && isPending;
  const canRetry = hasDomain && (isFailed || isDisabled);
  const statusMeta = DOMAIN_STATUS_META[domainStatus] ?? DOMAIN_STATUS_META.PENDING;
  const verificationToken = domainToken || "";
  const recordHost = verificationRecordHost || (domain ? `_albiz-verify.${domain}` : "");

  return (
    <div className="space-y-6">
      {/* Current profile URL */}
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border">
          <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Your Profile</p>
        </div>
        <div className="px-4 py-4">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-surface-raised">
            <Globe className="w-4 h-4 text-muted flex-shrink-0" />
            <span className="text-sm text-muted-strong font-mono">{domainConfig.mainDomain}/{handle}</span>
            <button
              onClick={() => copyToClipboard(`${domainConfig.mainDomain}/${handle}`, "profile")}
              className="ml-auto p-1 hover:bg-border rounded transition-colors flex-shrink-0"
            >
              {copied === "profile" ? <Check className="w-3.5 h-3.5 text-[#22c55e]" /> : <Copy className="w-3.5 h-3.5 text-muted" />}
            </button>
          </div>
          {hasDomain && isActive && (
            <div className="flex items-center gap-3 p-3 rounded-lg bg-surface-raised mt-2">
              <Globe className="w-4 h-4 text-[#22c55e] flex-shrink-0" />
              <span className="text-sm text-muted-strong font-mono">{domain}</span>
              <span className="text-[10px] font-medium text-[#22c55e] bg-[#22c55e]/10 px-2 py-0.5 rounded-full">Active</span>
              <button
                onClick={() => copyToClipboard(domain, "custom")}
                className="ml-auto p-1 hover:bg-border rounded transition-colors flex-shrink-0"
              >
                {copied === "custom" ? <Check className="w-3.5 h-3.5 text-[#22c55e]" /> : <Copy className="w-3.5 h-3.5 text-muted" />}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Custom Domain */}
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border">
          <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Custom Domain</p>
        </div>
        <div className="px-4 py-4 space-y-4">
          <p className="text-xs text-muted">
            Connect your own domain to your profile. Visitors will see your profile at your custom URL with a small Albiz Media badge.
          </p>

          {/* Domain input */}
          <div>
            <div className="flex gap-2">
              <div className="flex-1 relative">
                <input
                  type="text"
                  value={inputDomain}
                  onChange={e => { setInputDomain(e.target.value); setError(""); }}
                  placeholder="yourdomain.com"
                  disabled={!canEditInput}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-border bg-background text-foreground placeholder:text-muted focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                />
              </div>
              {canConnect && (
                <button
                  onClick={handleSave}
                  disabled={saving || !inputDomain.trim()}
                  className="px-4 py-2.5 text-sm font-medium rounded-lg bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Connect
                </button>
              )}
              {canVerify && (
                <button
                  onClick={handleVerify}
                  disabled={verifying}
                  className="px-4 py-2.5 text-sm font-medium rounded-lg bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  {verifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Verify
                </button>
              )}
              {canRetry && (
                <button
                  onClick={handleVerify}
                  disabled={verifying}
                  className="px-4 py-2.5 text-sm font-medium rounded-lg bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  {verifying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  Retry
                </button>
              )}
            </div>
            {error && <p className="text-xs text-accent mt-1.5">{error}</p>}
          </div>

          {/* Status indicator */}
          {hasDomain && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg" style={{ backgroundColor: statusMeta.bg, border: `1px solid ${statusMeta.dot}33` }}>
                {isFailed || isDisabled ? (
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" style={{ color: statusMeta.dot }} />
                ) : (
                  <div className={`w-2 h-2 rounded-full flex-shrink-0 ${statusMeta.pulse ? "animate-pulse" : ""}`} style={{ backgroundColor: statusMeta.dot }} />
                )}
                <span className="text-xs font-medium" style={{ color: statusMeta.text }}>{statusMeta.label}</span>
              </div>
              {failureReason && (isFailed || isDisabled) && (
                <p className="text-[11px] text-muted px-1">{failureReason}</p>
              )}
              {failureReason && !isFailed && !isDisabled && (
                <p className="text-[11px] text-muted px-1">Note: {failureReason}</p>
              )}
            </div>
          )}

          {/* DNS Instructions — only actionable while the user still needs to configure/fix something */}
          {hasDomain && (isPending || isFailed) && (
            <div className="rounded-lg border border-border overflow-hidden">
              <div className="px-3 py-2.5 bg-surface-raised border-b border-border">
                <p className="text-xs font-medium text-foreground">DNS Configuration</p>
                <p className="text-[11px] text-muted mt-0.5">Add these records at your domain registrar for <span className="font-mono">{domain}</span></p>
              </div>
              <div className="divide-y divide-subtle">
                {/* TXT record — proves you own this domain */}
                <div className="px-3 py-3">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-[10px] font-semibold tracking-wider text-muted uppercase">1. TXT Record — proves ownership</span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between bg-surface-raised rounded px-2.5 py-2 gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] text-muted block">Host</span>
                        <span className="text-xs text-foreground font-mono truncate block">{recordHost}</span>
                      </div>
                      <button onClick={() => copyToClipboard(recordHost, "host")} className="p-1 hover:bg-border rounded transition-colors flex-shrink-0">
                        {copied === "host" ? <Check className="w-3 h-3 text-[#22c55e]" /> : <Copy className="w-3 h-3 text-muted" />}
                      </button>
                    </div>
                    <div className="flex items-center justify-between bg-surface-raised rounded px-2.5 py-2 gap-2">
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] text-muted block">Value</span>
                        <span className="text-xs text-foreground font-mono truncate block">{verificationToken}</span>
                      </div>
                      <button onClick={() => copyToClipboard(verificationToken, "txt")} className="p-1 hover:bg-border rounded transition-colors flex-shrink-0">
                        {copied === "txt" ? <Check className="w-3 h-3 text-[#22c55e]" /> : <Copy className="w-3 h-3 text-muted" />}
                      </button>
                    </div>
                  </div>
                </div>
                {/* CNAME record — routes traffic */}
                <div className="px-3 py-3">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-[10px] font-semibold tracking-wider text-muted uppercase">2. CNAME Record — routes traffic (add for both @ and www)</span>
                  </div>
                  <div className="flex items-center justify-between bg-surface-raised rounded px-2.5 py-2 gap-2">
                    <div>
                      <span className="text-[10px] text-muted block">Points to</span>
                      <span className="text-xs text-foreground font-mono">{domainConfig.cnameTarget}</span>
                    </div>
                    <button onClick={() => copyToClipboard(domainConfig.cnameTarget, "cname")} className="p-1 hover:bg-border rounded transition-colors">
                      {copied === "cname" ? <Check className="w-3 h-3 text-[#22c55e]" /> : <Copy className="w-3 h-3 text-muted" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted mt-2">
                    If your registrar won't allow a CNAME at the root (@), use an A record instead — check their support docs for "apex domain" or "ALIAS/ANAME" support.
                    DNS changes can take up to 48 hours to propagate.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* In-progress note — nothing to configure, just waiting */}
          {hasDomain && isInProgress && (
            <p className="text-[11px] text-muted px-1">
              This can take a few minutes. Feel free to leave this page — we'll keep working on it in the background.
            </p>
          )}

          {/* Branding toggle — only show once fully active */}
          {hasDomain && isActive && (
            <div className="flex items-center justify-between py-1">
              <div>
                <p className="text-sm text-foreground">Show Albiz Media badge</p>
                <p className="text-xs text-muted mt-0.5">A small badge appears on your custom domain profile</p>
              </div>
              <button
                onClick={toggleBranding}
                className={`w-11 h-6 rounded-full transition-colors flex-shrink-0 relative ${showBranding ? "bg-accent" : "bg-border-strong"}`}
              >
                <div className={`w-5 h-5 rounded-full bg-background shadow-sm absolute top-0.5 transition-all ${showBranding ? "left-[22px]" : "left-0.5"}`} />
              </button>
            </div>
          )}

          {/* Remove domain */}
          {hasDomain && (
            <button
              onClick={() => setShowRemoveConfirm(true)}
              disabled={removing}
              className="flex items-center gap-2 text-xs text-muted hover:text-accent transition-colors"
            >
              {removing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
              Remove custom domain
            </button>
          )}
        </div>
      </div>

      {/* Remove confirmation */}
      {showRemoveConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !removing && setShowRemoveConfirm(false)} />
          <div className="relative bg-background rounded-xl shadow-xl max-w-sm w-full p-5">
            <h3 className="text-sm font-semibold text-foreground mb-1.5">Remove custom domain?</h3>
            <p className="text-xs text-muted mb-4">
              <span className="font-mono">{domain}</span> will stop pointing to your profile immediately. Your registrar's own DNS cache may take a little longer to catch up. You can reconnect it again at any time.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowRemoveConfirm(false)}
                disabled={removing}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-border text-muted-strong hover:bg-surface-raised transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleRemove}
                disabled={removing}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors disabled:opacity-40 flex items-center gap-2"
              >
                {removing && <Loader2 className="w-3 h-3 animate-spin" />}
                Remove domain
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview */}
      {hasDomain && isActive && (
        <div className="rounded-xl border border-border overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Preview</p>
          </div>
          <div className="px-4 py-4">
            <div className="rounded-lg border border-border overflow-hidden">
              {/* Fake browser bar */}
              <div className="bg-surface-raised border-b border-border px-3 py-2 flex items-center gap-2">
                <div className="flex gap-1.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-border" />
                  <div className="w-2.5 h-2.5 rounded-full bg-border" />
                  <div className="w-2.5 h-2.5 rounded-full bg-border" />
                </div>
                <div className="flex-1 bg-background rounded px-2.5 py-1 text-xs text-muted-strong font-mono border border-border">
                  {domain}
                </div>
              </div>
              {/* Profile preview */}
              <div className="bg-background p-4 relative">
                <div className="flex items-center gap-3">
                  {currentUser && (
                    <Avatar src={currentUser.avatar} name={currentUser.name} size={40} className="ring-1 ring-border" />
                  )}
                  <div>
                    <div className="flex items-center gap-1">
                      <span className="text-sm font-medium text-foreground">{currentUser?.name}</span>
                      <VerifiedBadge className="scale-75" />
                    </div>
                    <span className="text-xs text-muted">{currentUser?.title}</span>
                  </div>
                </div>
                {showBranding && (
                  <div className="mt-4 pt-3 border-t border-subtle flex items-center gap-1.5">
                    <AlbizLogo size={14} />
                    <span className="text-[10px] text-muted">Powered by Albiz Media</span>
                  </div>
                )}
              </div>
            </div>
            <p className="text-[11px] text-muted mt-3">This is how your profile appears when visited via your custom domain.</p>
          </div>
        </div>
      )}

      {/* Circle membership */}
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border">
          <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Circle Membership</p>
        </div>
        <div className="px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center">
                <VerifiedBadge />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">Circle Member</p>
                <p className="text-xs text-muted">Verified creator with full platform access</p>
              </div>
            </div>
            <span className="text-[10px] font-medium text-[#22c55e] bg-[#22c55e]/10 px-2 py-0.5 rounded-full">Active</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function AccountTab({ accountInfo, setAccountInfo, languageRegion: initialLanguageRegion, signOut, router, currentUser, setCurrentUser, currentUserId, userProfile, userRole, demographics }: {
  accountInfo: { label: string; value: string }[];
  setAccountInfo: React.Dispatch<React.SetStateAction<{ label: string; value: string }[]>>;
  languageRegion: { label: string; value: string }[];
  signOut: (options?: { callbackUrl?: string }) => Promise<void> | void;
  router: any;
  currentUser: { name: string; handle: string; title: string; avatar: string } | null;
  setCurrentUser: React.Dispatch<React.SetStateAction<{ name: string; handle: string; title: string; avatar: string } | null>>;
  currentUserId: number;
  userProfile: { name: string; avatar: string; title: string; handle: string; verified: boolean; isPremium: boolean; email: string } | null;
  userRole?: string | null;
  demographics?: { gender: string | null; birthYear: number | null } | null;
}) {
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [languageDropdown, setLanguageDropdown] = useState(false);
  const [regionDropdown, setRegionDropdown] = useState(false);
  const [timeZoneDropdown, setTimeZoneDropdown] = useState(false);
  const [currencyDropdown, setCurrencyDropdown] = useState(false);
  const [languageRegion, setLanguageRegion] = useState(initialLanguageRegion);

  // Dynamic locale datasets (loaded from /api/locale)
  const [localeLanguages, setLocaleLanguages] = useState<{ code: string; name: string; nativeName: string }[]>([]);
  const [localeTimezones, setLocaleTimezones] = useState<{ code: string; name: string; offset: number }[]>([]);
  const [localeCurrencies, setLocaleCurrencies] = useState<{ code: string; name: string; symbol: string; flag: string }[]>([]);
  const [langSearch, setLangSearch]   = useState("");
  const [tzSearch,   setTzSearch]     = useState("");
  const [currSearch, setCurrSearch]   = useState("");

  useEffect(() => {
    // Load locale datasets in parallel
    Promise.all([
      fetch("/api/locale?type=languages").then(r => r.json()),
      fetch("/api/locale?type=timezones").then(r => r.json()),
      fetch("/api/locale?type=currencies").then(r => r.json()),
    ]).then(([langs, tzs, curs]) => {
      setLocaleLanguages(langs);
      setLocaleTimezones(tzs);
      setLocaleCurrencies(curs);
    }).catch(() => {});

    // Load current saved preferences
    if (currentUserId) {
      fetch("/api/settings/language-region")
        .then(r => r.ok ? r.json() : null)
        .then(prefs => {
          if (!prefs) return;
          setLanguageRegion(prev => prev.map(item => {
            if (item.label === "Language" && prefs.language) return { ...item, value: prefs.language };
            if (item.label === "Time Zone" && prefs.timeZone) return { ...item, value: prefs.timeZone };
            if (item.label === "Currency" && prefs.currency) return { ...item, value: prefs.currency };
            return item;
          }));
          // Keep the Translate button's localStorage-backed preference in
          // sync with the server on every device/session, not just the one
          // that originally made the selection.
          if (prefs.language) localStorage.setItem("albiz-lang", prefs.language);
        }).catch(() => {});
    }
  }, [currentUserId]);
  const [showDeactivateModal, setShowDeactivateModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showAccountActionModal, setShowAccountActionModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [reactivationDate, setReactivationDate] = useState<string>("");
  const [deactivateStep, setDeactivateStep] = useState(1);
  const [deactivateReason, setDeactivateReason] = useState<string>("");
  const [deactivatePassword, setDeactivatePassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState(false);
  const [deactivateError, setDeactivateError] = useState<string>("");
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotEmail, setForgotEmail] = useState<string>("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [deleteStep, setDeleteStep] = useState(1);
  const [deleteReason, setDeleteReason] = useState<string>("");
  const [deletePassword, setDeletePassword] = useState<string>("");
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleteError, setDeleteError] = useState<string>("");

  const [gender, setGender] = useState("");
  const [genderDropdown, setGenderDropdown] = useState(false);
  const [birthYear, setBirthYear] = useState("");
  const [savingDemographics, setSavingDemographics] = useState(false);
  const [savedDemographics, setSavedDemographics] = useState(false);

  useEffect(() => {
    if (demographics) {
      setGender(demographics.gender || "");
      setBirthYear(demographics.birthYear ? String(demographics.birthYear) : "");
    }
  }, [demographics]);

  const deactivateReasons = [
    "Just need a break",
    "Too many ads",
    "Want to remove something",
    "Privacy concerns",
    "Created another account",
    "Trouble with getting started",
    "Too busy/too distracting",
    "Concerned about my data",
    "Can't find people to follow",
    "Something else",
  ];

  const deleteReasons = [
    "Privacy concerns",
    "Too many ads",
    "Want to remove something",
    "Created another account",
    "Trouble with getting started",
    "Not using anymore",
    "Concerned about my data",
    "Something else",
  ];

  // Filtered subsets based on search queries
  const filteredLanguages = langSearch.trim()
    ? localeLanguages.filter(l =>
        l.name.toLowerCase().includes(langSearch.toLowerCase()) ||
        l.nativeName.toLowerCase().includes(langSearch.toLowerCase()) ||
        l.code.toLowerCase().includes(langSearch.toLowerCase())
      )
    : localeLanguages;

  const filteredTimezones = tzSearch.trim()
    ? localeTimezones.filter(t =>
        t.name.toLowerCase().includes(tzSearch.toLowerCase()) ||
        t.code.toLowerCase().includes(tzSearch.toLowerCase())
      )
    : localeTimezones;

  const filteredCurrencies = currSearch.trim()
    ? localeCurrencies.filter(c =>
        c.name.toLowerCase().includes(currSearch.toLowerCase()) ||
        c.code.toLowerCase().includes(currSearch.toLowerCase()) ||
        c.symbol.toLowerCase().includes(currSearch.toLowerCase())
      )
    : localeCurrencies;

  const handleEdit = (label: string, value: string) => {
    setEditingField(label);
    setEditValue(value);
    setError("");
  };

  const handleSave = async () => {
    if (!editingField || !currentUser) return;
    setSaving(true);
    setError("");

    try {
      const fieldMap: Record<string, string> = {
        "Username": "handle",
        "Name": "name",
      };

      const dbField = fieldMap[editingField];
      if (!dbField) {
        setEditingField(null);
        setSaving(false);
        return;
      }

      // If editing username, check if it already exists before attempting update
      if (dbField === "handle" && editValue !== currentUser.handle) {
        const checkResponse = await fetch(`/api/users/${editValue}`);
        if (checkResponse.ok) {
          setError("This username already exists. Please choose another.");
          setSaving(false);
          return;
        }
      }

      // Get the current user's actual handle from the settings API
      const settingsResponse = await fetch(`/api/settings?userId=${currentUserId}`);
      if (!settingsResponse.ok) {
        setError("Failed to fetch user data. Please refresh the page.");
        setSaving(false);
        return;
      }

      const settingsData = await settingsResponse.json();
      const actualHandle = settingsData.user?.handle;

      if (!actualHandle) {
        setError("User not found. Please refresh the page.");
        setSaving(false);
        return;
      }

      const response = await fetch(`/api/users/${actualHandle}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [dbField]: editValue, requestingUserId: currentUserId }),
      });

      // Check for specific error statuses
      if (response.status === 409) {
        setError("This username already exists. Please choose another.");
        setSaving(false);
        return;
      }

      // For other errors, still try to verify if update succeeded
      if (!response.ok) {
        console.warn("Update response not OK, but checking if update succeeded");
      }

      // Verify the update by fetching user data again
      const verifyResponse = await fetch(`/api/settings?userId=${currentUserId}`);
      if (verifyResponse.ok) {
        const verifyData = await verifyResponse.json();
        const updatedValue = verifyData.user?.[dbField];

        if (updatedValue === editValue) {
          // Update succeeded, update local state
          setAccountInfo(prev => prev.map(item =>
            item.label === editingField ? { ...item, value: editValue } : item
          ));

          if (dbField === "handle") {
            setCurrentUser(prev => prev ? { ...prev, handle: editValue } : null);
          } else if (dbField === "name") {
            setCurrentUser(prev => prev ? { ...prev, name: editValue } : null);
          }

          setEditingField(null);

          // Dispatch event to update userProfile in AuthContext
          window.dispatchEvent(new CustomEvent("albiz-user-updated", { detail: { field: dbField, value: editValue } }));
        } else {
          setError("Update failed. Please try again.");
        }
      } else {
        setError("Failed to verify update. Please refresh the page.");
      }
    } catch (err: any) {
      console.error("Update error:", err);
      setError("Failed to update. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setEditingField(null);
    setEditValue("");
    setError("");
  };

  const handleSaveDemographics = async () => {
    setSavingDemographics(true);
    try {
      await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gender: gender || null, birthYear: birthYear ? parseInt(birthYear, 10) : null }),
      });
      setSavedDemographics(true);
      setTimeout(() => setSavedDemographics(false), 2500);
    } catch { }
    setSavingDemographics(false);
  };

  const handleLanguageSelect = async (lang: { code: string; name: string; nativeName?: string }) => {
    const displayName = lang.nativeName && lang.nativeName !== lang.name
      ? `${lang.nativeName} (${lang.name})`
      : lang.name;
    setLanguageRegion(prev => prev.map(item =>
      item.label === "Language" ? { ...item, value: lang.code } : item
    ));
    setLanguageDropdown(false);
    setLangSearch("");
    if (typeof localStorage !== "undefined") localStorage.setItem("albiz-lang", lang.code);
    // Save to backend
    try {
      await fetch("/api/settings/language-region", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: currentUserId, language: lang.code }),
      });
    } catch (err) {
      console.error("Failed to save language:", err);
    }
  };

  const handleRegionSelect = async (region: { code: string; name: string }) => {
    setLanguageRegion(prev => prev.map(item =>
      item.label === "Region" ? { ...item, value: region.name } : item
    ));
    setRegionDropdown(false);
    // Save to backend
    try {
      await fetch("/api/settings/language-region", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: currentUserId, region: region.code }),
      });
    } catch (err) {
      console.error("Failed to save region:", err);
    }
  };

  const handleTimeZoneSelect = async (timeZone: { code: string; name: string }) => {
    setLanguageRegion(prev => prev.map(item =>
      item.label === "Time Zone" ? { ...item, value: timeZone.code } : item
    ));
    setTimeZoneDropdown(false);
    setTzSearch("");
    if (typeof localStorage !== "undefined") localStorage.setItem("albiz-tz", timeZone.code);
    // Save to backend
    try {
      await fetch("/api/settings/language-region", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: currentUserId, timeZone: timeZone.code }),
      });
    } catch (err) {
      console.error("Failed to save time zone:", err);
    }
  };

  const handleCurrencySelect = async (currency: { code: string; name: string; symbol?: string }) => {
    setLanguageRegion(prev => prev.map(item =>
      item.label === "Currency" ? { ...item, value: currency.code } : item
    ));
    setCurrencyDropdown(false);
    setCurrSearch("");
    if (typeof localStorage !== "undefined") localStorage.setItem("albiz-currency", currency.code);
    // Save to backend
    try {
      await fetch("/api/settings/language-region", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: currentUserId, currency: currency.code }),
      });
    } catch (err) {
      console.error("Failed to save currency:", err);
    }
  };

  const handleDeactivate = async () => {
    setDeactivateError("");
    setDeactivating(true);
    try {
      // Verify password first
      const verifyResponse = await fetch("/api/auth/verify-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: currentUserId, password: deactivatePassword }),
      });

      if (!verifyResponse.ok) {
        const errorData = await verifyResponse.json();
        setDeactivateError(errorData.error || "Incorrect password. Please try again.");
        setDeactivating(false);
        return;
      }

      const response = await fetch("/api/users/deactivate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: currentUserId, reactivationDate }),
      });
      const responseData = await response.json();

      if (response.ok) {
        setShowDeactivateModal(false);
        await signOut();
        router.push("/");
      } else {
        setDeactivateError(responseData.error || "Failed to deactivate account. Please try again.");
      }
    } catch (err) {
      console.error("Failed to deactivate account:", err);
      setDeactivateError("Failed to deactivate account. Please try again.");
    } finally {
      setDeactivating(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotLoading(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail }),
      });
      if (response.ok) {
        setForgotSent(true);
      } else {
        showToast("Failed to send reset link. Please try again.");
      }
    } catch (err) {
      console.error("Failed to send reset link:", err);
      showToast("Failed to send reset link. Please try again.");
    } finally {
      setForgotLoading(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      // Get the actual handle from settings API first
      const settingsResponse = await fetch(`/api/settings?userId=${currentUserId}`);
      if (!settingsResponse.ok) {
        showToast("Failed to fetch user data. Please try again.");
        setDeleting(false);
        return;
      }

      const settingsData = await settingsResponse.json();
      const actualHandle = settingsData.user?.handle;

      if (!actualHandle) {
        showToast("User not found. Please try again.");
        setDeleting(false);
        return;
      }

      const response = await fetch(`/api/users/${actualHandle}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: currentUserId, password: deletePassword }),
      });

      if (response.ok) {
        setShowDeleteModal(false);
        await signOut();
        router.push("/");
      } else {
        const errorData = await response.json().catch(() => ({}));
        const errorMessage = errorData?.error || errorData?.message || "Failed to delete account. Please try again.";
        if (response.status === 401) {
          setDeleteError(errorMessage);
        } else {
          showToast(errorMessage);
        }
      }
    } catch (err) {
      console.error("Failed to delete account:", err);
      showToast("Failed to delete account. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border">
          <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Account Information</p>
        </div>
        {accountInfo.filter(item => !(item.label === "Username" && userRole === "NORMAL")).map((item, i, filteredArr) => {
          const isEditing = editingField === item.label;
          const isEditable = item.label === "Username" || item.label === "Name";

          return (
            <div key={item.label} className={`px-4 py-3.5 ${i < filteredArr.length - 1 ? "border-b border-subtle" : ""}`}>
              {isEditing ? (
                <div className="space-y-2">
                  <p className="text-xs text-muted">{item.label}</p>
                  <input
                    type="text"
                    value={editValue}
                    onChange={e => setEditValue(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-border focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/20"
                    autoFocus
                  />
                  {error && <p className="text-xs text-accent">{error}</p>}
                  <div className="flex gap-2">
                    <button
                      onClick={handleSave}
                      disabled={saving}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors disabled:opacity-50"
                    >
                      {saving ? "Saving..." : "Save"}
                    </button>
                    <button
                      onClick={handleCancel}
                      disabled={saving}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-border text-muted-strong hover:bg-surface-raised transition-colors disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-muted">{item.label}</p>
                    <p className="text-sm text-foreground mt-0.5">{item.value}</p>
                  </div>
                  {isEditable && (
                    <button
                      onClick={() => handleEdit(item.label, item.value)}
                      className="text-xs text-accent font-medium hover:text-accent-hover transition-colors"
                    >
                      Edit
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div className="px-4 py-3.5">
          <p className="text-xs text-muted">App Version</p>
          <p className="text-sm text-foreground mt-0.5">{process.env.NEXT_PUBLIC_APP_VERSION || 'v1.0.19'}</p>
        </div>
      </div>

      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border">
          <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Profile</p>
        </div>
        <div className="px-4 py-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="relative">
              <p className="text-xs text-muted mb-1.5">Gender</p>
              <div
                className="flex items-center justify-between px-3 py-2 rounded-lg border border-border bg-background cursor-pointer hover:bg-surface-raised transition-colors"
                onClick={() => setGenderDropdown(o => !o)}
              >
                <p className="text-sm text-foreground">{gender === "male" ? "Male" : gender === "female" ? "Female" : <span className="text-muted">Select</span>}</p>
                <ChevronDown className={`w-4 h-4 text-muted transition-transform ${genderDropdown ? "rotate-180" : ""}`} />
              </div>
              {genderDropdown && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-background border border-border rounded-lg shadow-lg z-10 overflow-hidden">
                  {[{ value: "male", label: "Male" }, { value: "female", label: "Female" }].map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => { setGender(opt.value); setGenderDropdown(false); }}
                      className={`w-full px-4 py-2.5 text-left text-sm transition-colors ${gender === opt.value ? "bg-accent/5 text-accent" : "text-foreground hover:bg-surface-raised"}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <p className="text-xs text-muted mb-1.5">Birth year <span className="text-muted font-normal">optional</span></p>
              <div className="relative">
                <select
                  value={birthYear}
                  onChange={e => setBirthYear(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-border focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/20 text-foreground bg-background appearance-none cursor-pointer"
                >
                  <option value="">Select year</option>
                  {Array.from(
                    { length: new Date().getFullYear() - 1950 + 1 },
                    (_, i) => new Date().getFullYear() - i
                  ).map((year) => (
                    <option key={year} value={year}>{year}</option>
                  ))}
                </select>
                <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none">
                  <svg className="w-4 h-4 text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                </div>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-muted mt-2">Used for audience demographics by accounts you follow.</p>
          <div className="flex items-center justify-between mt-3">
            {savedDemographics && <p className="text-xs text-muted">Saved</p>}
            <button
              onClick={handleSaveDemographics}
              disabled={savingDemographics}
              className="ml-auto px-4 py-1.5 rounded-lg bg-accent-strong text-white text-xs font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-50"
            >
              {savingDemographics ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border">
          <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Language & Region</p>
        </div>
        {languageRegion.map((item, i) => {
          const isLanguage = item.label === "Language";
          const isRegion   = item.label === "Region";
          const isTimeZone = item.label === "Time Zone";
          const isCurrency = item.label === "Currency";
          const isOpen = isLanguage ? languageDropdown : isRegion ? regionDropdown : isTimeZone ? timeZoneDropdown : isCurrency ? currencyDropdown : false;

          // Display label: resolve code → human-readable name from loaded datasets
          let displayValue = item.value;
          if (isLanguage && localeLanguages.length) {
            const found = localeLanguages.find(l => l.code === item.value);
            if (found) displayValue = found.nativeName && found.nativeName !== found.name
              ? `${found.nativeName} (${found.name})`
              : found.name;
          }
          if (isTimeZone && localeTimezones.length) {
            const found = localeTimezones.find(t => t.code === item.value);
            if (found) displayValue = found.name;
          }
          if (isCurrency && localeCurrencies.length) {
            const found = localeCurrencies.find(c => c.code === item.value);
            if (found) {
              const flag = currencyFlag(found.code);
              const sym  = found.symbol && found.symbol !== found.code ? `${found.symbol} ` : "";
              displayValue = `${flag ? flag + " " : ""}${sym}${found.code} – ${found.name}`;
            }
          }

          return (
            <div key={item.label} className={`relative ${i < languageRegion.length - 1 ? "border-b border-subtle" : ""}`}>
              <div
                className="flex items-center justify-between px-4 py-3.5 cursor-pointer hover:bg-surface-raised transition-colors"
                onClick={() => {
                  if (isLanguage) { setLanguageDropdown(v => !v); setRegionDropdown(false); setTimeZoneDropdown(false); setCurrencyDropdown(false); }
                  if (isRegion)   { setRegionDropdown(v => !v);   setLanguageDropdown(false); setTimeZoneDropdown(false); setCurrencyDropdown(false); }
                  if (isTimeZone) { setTimeZoneDropdown(v => !v); setLanguageDropdown(false); setRegionDropdown(false); setCurrencyDropdown(false); }
                  if (isCurrency) { setCurrencyDropdown(v => !v); setLanguageDropdown(false); setRegionDropdown(false); setTimeZoneDropdown(false); }
                }}
              >
                <div className="min-w-0 flex-1 pr-3">
                  <p className="text-xs text-muted">{item.label}</p>
                  <p className="text-sm text-foreground mt-0.5 truncate">{displayValue}</p>
                </div>
                {(isLanguage || isRegion || isTimeZone || isCurrency) && (
                  <ChevronDown className={`w-4 h-4 text-muted flex-shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                )}
              </div>

              {isOpen && (
                <div className="border-t border-subtle bg-surface-raised">
                  {/* Search input */}
                  <div className="px-3 py-2 border-b border-subtle">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        placeholder={`Search ${item.label.toLowerCase()}…`}
                        value={isLanguage ? langSearch : isTimeZone ? tzSearch : currSearch}
                        onChange={e => {
                          if (isLanguage) setLangSearch(e.target.value);
                          if (isTimeZone) setTzSearch(e.target.value);
                          if (isCurrency) setCurrSearch(e.target.value);
                        }}
                        onClick={e => e.stopPropagation()}
                        autoFocus
                        className="w-full pl-7 pr-3 py-1.5 bg-background border border-border rounded-lg text-sm text-foreground outline-none focus:ring-2 focus:ring-accent/20"
                      />
                    </div>
                  </div>
                  {/* Options list */}
                  <div className="max-h-56 overflow-y-auto">
                    {isLanguage && (filteredLanguages.length === 0 ? (
                      <p className="px-4 py-3 text-sm text-muted">No languages found</p>
                    ) : filteredLanguages.map(opt => (
                      <button key={opt.code} onClick={() => handleLanguageSelect(opt)}
                        className={`w-full px-4 py-2.5 text-left flex items-center justify-between hover:bg-subtle transition-colors ${item.value === opt.code ? "bg-accent-strong/10" : ""}`}
                      >
                        <span className="text-sm text-foreground">{opt.nativeName && opt.nativeName !== opt.name ? `${opt.nativeName}` : opt.name}</span>
                        {opt.nativeName !== opt.name && <span className="text-xs text-muted ml-2">{opt.name}</span>}
                      </button>
                    )))}
                    {isRegion && (
                      <p className="px-4 py-3 text-sm text-muted">Region is set automatically from your profile country.</p>
                    )}
                    {isTimeZone && (filteredTimezones.length === 0 ? (
                      <p className="px-4 py-3 text-sm text-muted">No timezones found</p>
                    ) : filteredTimezones.map(opt => (
                      <button key={opt.code} onClick={() => handleTimeZoneSelect(opt)}
                        className={`w-full px-4 py-2.5 text-left text-sm hover:bg-subtle transition-colors ${item.value === opt.code ? "bg-accent-strong/10 text-accent" : "text-foreground"}`}
                      >
                        {opt.name}
                      </button>
                    )))}
                    {isCurrency && (filteredCurrencies.length === 0 ? (
                      <p className="px-4 py-3 text-sm text-muted">No currencies found</p>
                    ) : filteredCurrencies.map(opt => {
                      const flag = currencyFlag(opt.code);
                      const sym  = opt.symbol && opt.symbol !== opt.code ? opt.symbol : "";
                      return (
                        <button key={opt.code} onClick={() => handleCurrencySelect(opt)}
                          className={`w-full px-4 py-2.5 text-left flex items-center gap-2 hover:bg-subtle transition-colors ${item.value === opt.code ? "bg-accent-strong/10" : ""}`}
                        >
                          <span className="w-6 text-base leading-none text-center flex-shrink-0 select-none">{flag}</span>
                          <span className="w-5 text-sm text-center text-muted-strong flex-shrink-0">{sym}</span>
                          <span className="text-xs font-semibold text-muted w-9 flex-shrink-0">{opt.code}</span>
                          <span className="text-sm text-foreground flex-1 min-w-0 truncate">– {opt.name}</span>
                          {item.value === opt.code && <Check className="w-3.5 h-3.5 text-accent flex-shrink-0" />}
                        </button>
                      );
                    }))}

                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border">
          <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Account Management</p>
        </div>
        <div className="px-4 py-4">
          <p className="text-sm text-muted mb-3">Want to take a break or leave?</p>
          <button
            onClick={() => setShowAccountActionModal(true)}
            className="px-4 py-2 text-sm text-accent font-medium bg-accent-strong/10 hover:bg-accent-strong/20 rounded-lg transition-colors"
          >
            Deactivate or Delete Account
          </button>
        </div>
      </div>

      {/* Account Action Modal */}
      {showAccountActionModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowAccountActionModal(false)} />
          <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
            <div className="px-6 pt-6 pb-4">
              <h2 className="text-lg font-semibold text-foreground mb-1">Account Actions</h2>
              <p className="text-sm text-muted">
                Choose what you want to do with your account.
              </p>
            </div>
            <div className="px-6 pb-6 space-y-3">
              <button
                onClick={() => {
                  setShowAccountActionModal(false);
                  setShowDeactivateModal(true);
                }}
                className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl border border-border hover:bg-surface-raised hover:border-border-strong transition-colors group"
              >
                <div className="text-left">
                  <p className="text-sm font-medium text-foreground group-hover:text-accent transition-colors">Deactivate Account</p>
                  <p className="text-xs text-muted mt-0.5">Temporarily disable your account</p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted group-hover:text-accent transition-colors" />
              </button>
              <button
                onClick={() => {
                  setShowAccountActionModal(false);
                  setShowDeleteModal(true);
                }}
                className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl border border-border hover:bg-surface-raised hover:border-border-strong transition-colors group"
              >
                <div className="text-left">
                  <p className="text-sm font-medium text-accent">Delete Account</p>
                  <p className="text-xs text-muted mt-0.5">Permanently delete your account and data</p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted group-hover:text-accent transition-colors" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Deactivate Account Modal */}
      {showDeactivateModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowDeactivateModal(false)} />
          <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
            {/* Step 1: Reason Selection */}
            {deactivateStep === 1 && (
              <>
                <div className="px-6 pt-6 pb-4">
                  <h2 className="text-xl font-bold text-foreground mb-2">Deactivating your account</h2>
                  <p className="text-sm text-muted mb-4">
                    Deactivating your account is temporary, and it means that your profile will be hidden until you reactivate it by logging in to your account.
                  </p>
                  <p className="text-sm font-medium text-foreground mb-3">Why are you deactivating?</p>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {deactivateReasons.map((reason) => (
                      <button
                        key={reason}
                        onClick={() => setDeactivateReason(reason)}
                        className={`w-full px-4 py-3 rounded-xl border text-sm font-medium transition-colors text-left ${deactivateReason === reason
                          ? "border-accent bg-accent-strong/10 text-accent"
                          : "border-border text-foreground hover:bg-surface-raised"
                          }`}
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="px-6 py-4 bg-surface-raised flex gap-3">
                  <button
                    onClick={() => {
                      setShowDeactivateModal(false);
                      setDeactivateStep(1);
                      setDeactivateReason("");
                    }}
                    className="flex-1 py-2.5 rounded-xl border border-border text-sm font-medium text-muted-strong hover:bg-card transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => setDeactivateStep(2)}
                    disabled={!deactivateReason}
                    className="flex-1 py-2.5 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Continue
                  </button>
                </div>
              </>
            )}

            {/* Step 2: Reactivation Date */}
            {deactivateStep === 2 && (
              <>
                <div className="px-6 pt-6 pb-4">
                  <h2 className="text-xl font-bold text-foreground mb-2">Deactivate Account</h2>
                  <p className="text-sm text-muted mb-4">
                    Deactivating your account will hide your profile and posts. You can reactivate it anytime by signing back in.
                  </p>
                  <p className="text-sm font-medium text-foreground mb-3">When do you want to reactivate your account?</p>
                  <input
                    type="date"
                    value={reactivationDate}
                    onChange={(e) => setReactivationDate(e.target.value)}
                    min={new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0]}
                    className="w-full px-4 py-3 rounded-xl border border-border text-sm text-foreground focus:outline-none focus:border-accent transition-colors"
                  />
                  {reactivationDate && (
                    <div className="mt-4 p-3 bg-card rounded-lg">
                      <p className="text-xs text-muted">
                        You can reactivate your account on{" "}
                        <span className="font-medium text-foreground">
                          {new Date(reactivationDate).toLocaleDateString("en-US", {
                            weekday: "long",
                            year: "numeric",
                            month: "long",
                            day: "numeric",
                          })}
                        </span>
                      </p>
                    </div>
                  )}
                </div>
                <div className="px-6 py-4 bg-surface-raised flex gap-3">
                  <button
                    onClick={() => setDeactivateStep(1)}
                    className="flex-1 py-2.5 rounded-xl border border-border text-sm font-medium text-muted-strong hover:bg-card transition-colors"
                  >
                    Back
                  </button>
                  <button
                    onClick={() => setDeactivateStep(3)}
                    disabled={!reactivationDate}
                    className="flex-1 py-2.5 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Continue
                  </button>
                </div>
              </>
            )}

            {/* Step 3: Password Confirmation */}
            {deactivateStep === 3 && (
              <>
                <div className="px-6 pt-6 pb-4">
                  <h2 className="text-xl font-bold text-foreground mb-2">Deactivate Account</h2>
                  <p className="text-sm text-muted mb-4">
                    To confirm deactivation, please enter your password.
                  </p>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={deactivatePassword}
                      onChange={(e) => {
                        setDeactivatePassword(e.target.value);
                        setDeactivateError("");
                      }}
                      placeholder="Enter your password"
                      className="w-full px-4 py-3 pr-12 rounded-xl border border-border text-sm text-foreground focus:outline-none focus:border-accent transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  {deactivateError && (
                    <p className="mt-2 text-xs text-accent">{deactivateError}</p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(userProfile?.email || "");
                      setShowForgotPassword(true);
                    }}
                    className="mt-3 text-xs text-muted hover:text-foreground transition-colors"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="px-6 py-4 bg-surface-raised flex gap-3">
                  <button
                    onClick={() => setDeactivateStep(2)}
                    className="flex-1 py-2.5 rounded-xl border border-border text-sm font-medium text-muted-strong hover:bg-card transition-colors"
                  >
                    Back
                  </button>
                  <button
                    onClick={handleDeactivate}
                    disabled={deactivating || !deactivatePassword}
                    className="flex-1 py-2.5 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {deactivating ? "Deactivating..." : "Deactivate"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Forgot Password Modal */}
      {showForgotPassword && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowForgotPassword(false)} />
          <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
            {!forgotSent ? (
              <>
                <div className="px-8 pt-8 pb-8">
                  <button
                    type="button"
                    onClick={() => setShowForgotPassword(false)}
                    className="flex items-center gap-1.5 text-xs text-muted hover:text-foreground mb-6 transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Back
                  </button>
                  <h2 className="text-xl font-bold text-center text-foreground mb-1">Forgot your password?</h2>
                  <p className="text-sm text-muted text-center mb-6">Enter your email and we'll send you a reset link.</p>
                  <form onSubmit={handleForgotPassword} className="space-y-4">
                    <div>
                      <label className="text-xs font-medium text-muted-strong block mb-1.5">Email</label>
                      <input
                        type="email"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-4 py-2.5 rounded-xl bg-card border border-border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all"
                        autoFocus
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={forgotLoading || !forgotEmail.trim()}
                      className="w-full py-2.5 rounded-xl bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {forgotLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                      Send reset link
                    </button>
                  </form>
                </div>
              </>
            ) : (
              <div className="px-8 pt-8 pb-8 text-center">
                <h2 className="text-xl font-bold text-foreground mb-2">Check your email</h2>
                <p className="text-sm text-muted mb-6">
                  If an account exists for <span className="text-foreground font-medium">{forgotEmail}</span>, you'll receive a password reset link shortly.
                </p>
                <button
                  onClick={() => {
                    setShowForgotPassword(false);
                    setForgotSent(false);
                    setForgotEmail("");
                  }}
                  className="w-full py-2.5 rounded-xl bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delete Account Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowDeleteModal(false)} />
          <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
            {/* Step 1: Reason Selection */}
            {deleteStep === 1 && (
              <>
                <div className="px-6 pt-6 pb-4">
                  <h2 className="text-xl font-bold text-accent mb-2">Deleting your account</h2>
                  <p className="text-sm text-muted mb-4">
                    Deleting your account is permanent. All your data including posts, connections, and profile information will be permanently deleted.
                  </p>
                  <p className="text-sm font-medium text-foreground mb-3">Why are you deleting your account?</p>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {deleteReasons.map((reason) => (
                      <button
                        key={reason}
                        onClick={() => setDeleteReason(reason)}
                        className={`w-full px-4 py-3 rounded-xl border text-sm font-medium transition-colors text-left ${deleteReason === reason
                          ? "border-accent bg-accent-strong/10 text-accent"
                          : "border-border text-foreground hover:bg-surface-raised"
                          }`}
                      >
                        {reason}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="px-6 py-4 bg-surface-raised flex gap-3">
                  <button
                    onClick={() => {
                      setShowDeleteModal(false);
                      setDeleteStep(1);
                      setDeleteReason("");
                    }}
                    className="flex-1 py-2.5 rounded-xl border border-border text-sm font-medium text-muted-strong hover:bg-card transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => setDeleteStep(2)}
                    disabled={!deleteReason}
                    className="flex-1 py-2.5 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Continue
                  </button>
                </div>
              </>
            )}

            {/* Step 2: Password Confirmation */}
            {deleteStep === 2 && (
              <>
                <div className="px-6 pt-6 pb-4">
                  <h2 className="text-xl font-bold text-accent mb-2">Delete Account</h2>
                  <p className="text-sm text-muted mb-4">
                    This action cannot be undone. All your data including posts, connections, and profile information will be permanently deleted.
                  </p>
                  <div className="bg-accent-strong/10 px-4 py-3 rounded-lg mb-4">
                    <p className="text-sm text-accent font-medium">Warning: This action is irreversible.</p>
                  </div>
                  <p className="text-sm font-medium text-foreground mb-3">To confirm deletion, please enter your password.</p>
                  <div className="relative">
                    <input
                      type={showDeletePassword ? "text" : "password"}
                      value={deletePassword}
                      onChange={(e) => {
                        setDeletePassword(e.target.value);
                        setDeleteError("");
                      }}
                      placeholder="Enter your password"
                      className="w-full px-4 py-3 pr-12 rounded-xl border border-border text-sm text-foreground focus:outline-none focus:border-accent transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDeletePassword(!showDeletePassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground transition-colors"
                    >
                      {showDeletePassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  {deleteError && (
                    <p className="mt-2 text-xs text-accent">{deleteError}</p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(userProfile?.email || "");
                      setShowForgotPassword(true);
                    }}
                    className="mt-3 text-xs text-muted hover:text-foreground transition-colors"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="px-6 py-4 bg-surface-raised flex gap-3">
                  <button
                    onClick={() => setDeleteStep(1)}
                    className="flex-1 py-2.5 rounded-xl border border-border text-sm font-medium text-muted-strong hover:bg-card transition-colors"
                  >
                    Back
                  </button>
                  <button
                    onClick={handleDelete}
                    disabled={deleting || !deletePassword}
                    className="flex-1 py-2.5 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {deleting ? "Deleting..." : "Delete Account"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <button
        onClick={async () => { await signOut(); router.push("/"); }}
        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-border text-muted-strong hover:bg-surface-raised transition-colors"
      >
        <LogOut className="w-4 h-4" />
        <span className="text-sm font-medium">Sign out</span>
      </button>
    </div>
  );
}

// Shown only while behaviour tracking is switched on server-side. Tells people what is
// recorded and lets them turn it off or clear it.
function PersonalizationCard() {
  const [prefs, setPrefs] = useState<{ personalizationEnabled: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [inferred, setInferred] = useState<{ topics: { key: string; label: string }[]; authors: { key: string; label: string }[] }>({ topics: [], authors: [] });
  const on = trackerEnabled();
  useEffect(() => {
    if (!on) return;
    fetch("/api/rec/prefs").then(r => (r.ok ? r.json() : null)).then(j => j && setPrefs(j)).catch(() => { });
    fetch("/api/rec/affinity").then(r => (r.ok ? r.json() : null)).then(j => j && setInferred(j)).catch(() => { });
  }, [on]);
  const removeInferred = async (kind: "topic" | "author", key: string) => {
    const r = await fetch("/api/rec/affinity", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, key }) }).catch(() => null);
    if (r?.ok) setInferred(p => ({ topics: p.topics.filter(t => !(kind === "topic" && t.key === key)), authors: p.authors.filter(a => !(kind === "author" && a.key === key)) }));
  };
  if (!on || !prefs) return null;
  const update = async (body: object, msg: string) => {
    setBusy(true);
    try {
      const r = await fetch("/api/rec/prefs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (r.ok) { setPrefs(await r.json()); showToast(msg); } else showToast("Could not update. Please try again.");
    } catch { showToast("Could not update. Please try again."); }
    setBusy(false);
  };
  return (
    <div className="rounded-xl border border-border overflow-hidden">
      <div className="px-4 py-3 border-b border-border flex items-center gap-2">
        <Shield className="w-4 h-4 text-muted" />
        <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Personalised recommendations</p>
      </div>
      <p className="px-4 pt-3 pb-2 text-xs text-muted">
        To tailor your feed we record which posts and videos you view, how long you watch or read, what you save and follow,
        the profiles you open and what you search for. Search text is kept for 30 days and profile visits for 90 days.
        We never use private messages.
      </p>
      {prefs.personalizationEnabled && (inferred.topics.length > 0 || inferred.authors.length > 0) && (
        <div className="px-4 pb-3">
          <p className="text-xs text-muted mb-2">Topics and creators we think you like (remove any you don&apos;t want):</p>
          <div className="flex flex-wrap gap-2">
            {inferred.topics.map(t => (
              <span key={`t${t.key}`} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-full border border-border">
                {t.label}<button aria-label={`Remove ${t.label}`} onClick={() => removeInferred("topic", t.key)} className="text-muted hover:text-foreground">×</button>
              </span>
            ))}
            {inferred.authors.map(a => (
              <span key={`a${a.key}`} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-full border border-border">
                {a.label}<button aria-label={`Remove ${a.label}`} onClick={() => removeInferred("author", a.key)} className="text-muted hover:text-foreground">×</button>
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="px-4 pb-4 flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => update({ enabled: !prefs.personalizationEnabled }, prefs.personalizationEnabled ? "Personalisation turned off" : "Personalisation turned on")}
          className="px-3 py-1.5 text-xs rounded-lg border border-border hover:bg-surface-raised disabled:opacity-50">
          {prefs.personalizationEnabled ? "Turn off personalisation" : "Turn on personalisation"}
        </button>
        <button disabled={busy} onClick={() => update({ reset: true }, "Your activity data was cleared")}
          className="px-3 py-1.5 text-xs rounded-lg border border-border hover:bg-surface-raised disabled:opacity-50">
          Clear my activity data
        </button>
      </div>
    </div>
  );
}

function PrivacySafetyTab({ userId }: { userId: number }) {
  const pathname = usePathname();
  const [blockedUsers, setBlockedUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [unblocking, setUnblocking] = useState<number | null>(null);

  const [mutedUsers, setMutedUsers] = useState<any[]>([]);
  const [mutedLoading, setMutedLoading] = useState(true);
  const [unmuting, setUnmuting] = useState<number | null>(null);

  useEffect(() => {
    setLoading(true);
    api.getBlockedUsers(userId)
      .then(setBlockedUsers)
      .catch(() => { })
      .finally(() => setLoading(false));

    setMutedLoading(true);
    api.getMutedUsers()
      .then(data => setMutedUsers(Array.isArray(data) ? data : []))
      .catch(() => { })
      .finally(() => setMutedLoading(false));
  }, [userId]);

  const handleUnblock = async (blockedId: number) => {
    setUnblocking(blockedId);
    try {
      await api.unblockUser(userId, blockedId);
      setBlockedUsers(prev => prev.filter(u => u.blockedId !== blockedId));
    } catch { }
    setUnblocking(null);
  };

  const handleUnmute = async (mutedId: number) => {
    setUnmuting(mutedId);
    try {
      await api.unmuteUser(mutedId);
      setMutedUsers(prev => prev.filter(u => u.mutedId !== mutedId));
    } catch { }
    setUnmuting(null);
  };

  return (
    <div className="space-y-6">
      <PersonalizationCard />
      {/* Muted Users */}
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-muted" />
            <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Muted Accounts</p>
          </div>
        </div>
        <p className="px-4 pt-3 pb-2 text-xs text-muted">
          Muted accounts&apos; posts are hidden from your feed. They can still see your profile and posts.
        </p>
        <div className="px-4 pb-4">
          {mutedLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-muted" /></div>
          ) : mutedUsers.length === 0 ? (
            <div className="text-center py-8">
              <Shield className="w-8 h-8 text-border mx-auto mb-2" />
              <p className="text-sm text-muted">No muted accounts</p>
              <p className="text-xs text-muted mt-1">You haven&apos;t muted anyone yet</p>
            </div>
          ) : (
            <div className="space-y-1 mt-2">
              {mutedUsers.map(person => (
                <div key={person.mutedId} className="flex items-center gap-3 p-3 rounded-xl border border-border hover:border-border-strong transition-colors">
                  <Link href={`/${person.handle}?from=${encodeURIComponent(pathname)}`} className="flex-shrink-0">
                    <Avatar src={person.avatar} name={person.name} size={40} className="ring-1 ring-border" />
                  </Link>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-medium text-foreground truncate">{person.name}</span>
                      {person.verified && <VerifiedBadge className="scale-75" />}
                      {(person.role === "CIRCLE" || person.role === "ADMIN") && (
                        <span className="px-1.5 py-0.5 bg-accent/10 text-accent text-[11px] font-semibold rounded">Circle</span>
                      )}
                    </div>
                    <span className="text-xs text-muted truncate block">@{person.handle}</span>
                  </div>
                  <button
                    onClick={() => handleUnmute(person.mutedId)}
                    disabled={unmuting === person.mutedId}
                    className="px-3 py-1.5 text-xs font-medium rounded-full border border-border text-muted-strong hover:bg-surface-raised transition-colors disabled:opacity-50 flex items-center gap-1"
                  >
                    {unmuting === person.mutedId ? <Loader2 className="w-3 h-3 animate-spin" /> : <X className="w-3 h-3" />}
                    Unmute
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Blocked Users */}
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-muted" />
            <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Blocked Users</p>
          </div>
        </div>
        <p className="px-4 pt-3 pb-2 text-xs text-muted">
          Blocked users cannot see your profile, posts, or interact with you. You can unblock them anytime.
        </p>
        <div className="px-4 pb-4">
          {loading ? (
            <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-muted" /></div>
          ) : blockedUsers.length === 0 ? (
            <div className="text-center py-8">
              <Shield className="w-8 h-8 text-border mx-auto mb-2" />
              <p className="text-sm text-muted">No blocked users</p>
              <p className="text-xs text-muted mt-1">You haven&apos;t blocked anyone yet</p>
            </div>
          ) : (
            <div className="space-y-1 mt-2">
              {blockedUsers.map(person => (
                <div key={person.blockedId} className="flex items-center gap-3 p-3 rounded-xl border border-border hover:border-border-strong transition-colors">
                  <Link href={`/${person.handle}?from=${encodeURIComponent(pathname)}`} className="flex-shrink-0">
                    <Avatar src={person.avatar} name={person.name} size={40} className="ring-1 ring-border" />
                  </Link>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-medium text-foreground truncate">{person.name}</span>
                      {person.verified && <VerifiedBadge className="scale-75" />}
                      {(person.role === "CIRCLE" || person.role === "ADMIN") && (
                        <span className="px-1.5 py-0.5 bg-accent/10 text-accent text-[11px] font-semibold rounded">Circle</span>
                      )}
                    </div>
                    <span className="text-xs text-muted truncate block">@{person.handle}</span>
                  </div>
                  <button
                    onClick={() => handleUnblock(person.blockedId)}
                    disabled={unblocking === person.blockedId}
                    className="px-3 py-1.5 text-xs font-medium rounded-full border border-border text-muted-strong hover:bg-surface-raised transition-colors disabled:opacity-50 flex items-center gap-1"
                  >
                    {unblocking === person.blockedId ? <Loader2 className="w-3 h-3 animate-spin" /> : <X className="w-3 h-3" />}
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SecurityTab({ userId }: { userId: number }) {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [step, setStep] = useState<"idle" | "password" | "code">("idle");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showDisableModal, setShowDisableModal] = useState(false);
  const [disablePassword, setDisablePassword] = useState("");
  const [disableError, setDisableError] = useState("");
  const [disabling, setDisabling] = useState(false);

  useEffect(() => {
    fetch("/api/auth/2fa/status")
      .then(r => r.json())
      .then(d => setEnabled(!!d.enabled))
      .catch(() => { })
      .finally(() => setLoading(false));
  }, []);

  const handleVerifyPasswordForEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const verifyRes = await fetch("/api/auth/verify-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, password }),
      });
      if (!verifyRes.ok) {
        const d = await verifyRes.json();
        setError(d.error || "Incorrect password. Please try again.");
        return;
      }
      const enableRes = await fetch("/api/auth/2fa/enable", { method: "POST" });
      const enableData = await enableRes.json();
      if (!enableRes.ok) {
        setError(enableData.error || "Failed to send code. Please try again.");
        return;
      }
      setCode("");
      setStep("code");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/2fa/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Invalid or expired code.");
        return;
      }
      setEnabled(true);
      setStep("idle");
      setPassword("");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDisable = async () => {
    setDisableError("");
    setDisabling(true);
    try {
      const verifyRes = await fetch("/api/auth/verify-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, password: disablePassword }),
      });
      if (!verifyRes.ok) {
        const d = await verifyRes.json();
        setDisableError(d.error || "Incorrect password. Please try again.");
        return;
      }
      const res = await fetch("/api/auth/2fa/disable", { method: "POST" });
      if (!res.ok) {
        setDisableError("Failed to turn off two-factor authentication. Please try again.");
        return;
      }
      setEnabled(false);
      setShowDisableModal(false);
      setDisablePassword("");
    } catch {
      setDisableError("Something went wrong. Please try again.");
    } finally {
      setDisabling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-muted" />
            <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Two-Factor Authentication</p>
          </div>
        </div>
        <div className="px-4 py-4">
          {loading ? (
            <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-muted" /></div>
          ) : step === "idle" ? (
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm text-foreground font-medium">{enabled ? "Enabled" : "Disabled"}</p>
                <p className="text-xs text-muted mt-0.5">
                  {enabled
                    ? "A code is emailed to you each time you sign in."
                    : "Get a code emailed to you each time you sign in, in addition to your password."}
                </p>
              </div>
              {enabled ? (
                <button
                  onClick={() => { setShowDisableModal(true); setDisableError(""); setDisablePassword(""); }}
                  className="px-3 py-1.5 text-xs font-medium rounded-full border border-border text-muted-strong hover:bg-surface-raised transition-colors flex-shrink-0"
                >
                  Turn off
                </button>
              ) : (
                <button
                  onClick={() => { setError(""); setPassword(""); setStep("password"); }}
                  className="px-3 py-1.5 text-xs font-medium rounded-full bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors flex-shrink-0"
                >
                  Turn on
                </button>
              )}
            </div>
          ) : step === "password" ? (
            <form onSubmit={handleVerifyPasswordForEnable} className="space-y-3">
              <p className="text-xs text-muted">Confirm your password to continue.</p>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={e => { setPassword(e.target.value); setError(""); }}
                  placeholder="Password"
                  className="w-full px-3 py-2 rounded-lg bg-surface-raised border border-border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all pr-9"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-strong hover:text-muted"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {error && <p className="text-xs text-accent">{error}</p>}
              <div className="flex gap-2">
                <button type="button" onClick={() => setStep("idle")} className="px-3 py-1.5 text-xs font-medium rounded-full border border-border text-muted-strong hover:bg-surface-raised transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={submitting || !password} className="px-3 py-1.5 text-xs font-medium rounded-full bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors disabled:opacity-50 flex items-center gap-1.5">
                  {submitting && <Loader2 className="w-3 h-3 animate-spin" />}
                  Continue
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleConfirmCode} className="space-y-3">
              <p className="text-xs text-muted">Enter the 6-digit code we emailed you.</p>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={e => { setCode(e.target.value.replace(/\D/g, "")); setError(""); }}
                placeholder="123456"
                className="w-full px-3 py-2 rounded-lg bg-surface-raised border border-border text-sm tracking-[0.3em] text-center outline-none focus:ring-2 focus:ring-accent/20 transition-all"
                autoFocus
              />
              {error && <p className="text-xs text-accent">{error}</p>}
              <div className="flex gap-2">
                <button type="button" onClick={() => setStep("idle")} className="px-3 py-1.5 text-xs font-medium rounded-full border border-border text-muted-strong hover:bg-surface-raised transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={submitting || !code} className="px-3 py-1.5 text-xs font-medium rounded-full bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors disabled:opacity-50 flex items-center gap-1.5">
                  {submitting && <Loader2 className="w-3 h-3 animate-spin" />}
                  Confirm
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {showDisableModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowDisableModal(false)} />
          <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
            <div className="px-6 pt-6 pb-4">
              <h2 className="text-xl font-bold text-foreground mb-2">Turn off two-factor authentication?</h2>
              <p className="text-sm text-muted mb-4">Confirm your password to continue.</p>
              <input
                type="password"
                value={disablePassword}
                onChange={e => { setDisablePassword(e.target.value); setDisableError(""); }}
                placeholder="Password"
                className="w-full px-4 py-2.5 rounded-xl bg-card border border-border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all"
                autoFocus
              />
              {disableError && <p className="text-xs text-accent mt-2">{disableError}</p>}
            </div>
            <div className="px-6 py-4 bg-surface-raised flex gap-3">
              <button
                onClick={() => setShowDisableModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-border text-sm font-medium text-muted-strong hover:bg-card transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDisable}
                disabled={disabling || !disablePassword}
                className="flex-1 py-2.5 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {disabling && <Loader2 className="w-4 h-4 animate-spin" />}
                Turn off
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── SVG brand icons (simple, on-brand) ─────────────────────────────────────

function XIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function InstagramIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
    </svg>
  );
}

function FacebookIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

function LinkedInIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  );
}

function MessengerIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 0C5.373 0 0 4.974 0 11.111c0 3.498 1.744 6.614 4.469 8.652V24l4.088-2.242c1.092.3 2.246.464 3.443.464 6.627 0 12-4.974 12-11.111S18.627 0 12 0zm1.191 14.963l-3.055-3.26-5.963 3.26 6.559-6.963 3.13 3.26 5.889-3.26-6.56 6.963z" />
    </svg>
  );
}

function WhatsAppIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

const PLATFORMS = [
  {
    key: "twitter",
    label: "X (Twitter)",
    description: "Sync direct messages from X",
    Icon: XIcon,
    color: "#a1a1aa",
    bg: "#a1a1aa18",
  },
  {
    key: "instagram",
    label: "Instagram",
    description: "Receive Instagram DMs",
    Icon: InstagramIcon,
    color: "#E1306C",
    bg: "#E1306C18",
  },
  {
    key: "messenger",
    label: "Messenger",
    description: "Connect Facebook Messenger",
    Icon: MessengerIcon,
    color: "#0084FF",
    bg: "#0084FF18",
  },
  {
    key: "facebook",
    label: "Facebook",
    description: "Facebook Page messages",
    Icon: FacebookIcon,
    color: "#1877F2",
    bg: "#1877F218",
  },
  {
    key: "whatsapp",
    label: "WhatsApp",
    description: "WhatsApp Business messages",
    Icon: WhatsAppIcon,
    color: "#25D366",
    bg: "#25D36618",
  },
  {
    key: "linkedin",
    label: "LinkedIn",
    description: "Link your account — full messaging requires LinkedIn partner access",
    Icon: LinkedInIcon,
    color: "#0A66C2",
    bg: "#0A66C218",
  },
];

// Live avatar — routes through our server proxy to avoid CORS and Instagram blocks.
// WhatsApp is phone-based; shows letter initial immediately.
function SocialAvatar({ platform, handle }: { platform: string; handle: string }) {
  const [failed, setFailed] = useState(false);

  // Reset when handle or platform changes
  useEffect(() => { setFailed(false); }, [handle, platform]);

  if (!handle) return null;

  const noAvatar = platform === "whatsapp";
  const src = `/api/social/avatar?platform=${encodeURIComponent(platform)}&handle=${encodeURIComponent(handle)}`;

  return (
    <div className="w-14 h-14 rounded-2xl bg-card overflow-hidden flex items-center justify-center flex-shrink-0">
      {noAvatar || failed ? (
        <span className="text-xl font-bold text-foreground">{handle.charAt(0).toUpperCase()}</span>
      ) : (

        <img
          key={src}
          src={src}
          alt={handle}
          className="w-full h-full object-cover"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

function NotificationsTab({ userId, userRole }: { userId: number; userRole?: string | null }) {
  const { permission, isRegistering, isAvailable, requestAndRegister, disable } = usePushNotifications(true);
  const [notifications, setNotifications] = useState({
    push: {
      posts: true,
      stories: true,
      comments: true,
      likes: true,
      follows: true,
      mentions: true,
      messages: true,
      circlePosts: true,
    },
    email: {
      posts: false,
      stories: false,
      comments: false,
      likes: false,
      follows: true,
      mentions: false,
      circleUpdates: true,
      marketing: true,
    },
  });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/settings/notifications?userId=${userId}`)
      .then(r => r.json())
      .then(data => {
        if (data.notifications) {
          setNotifications(data.notifications);
        }
      })
      .catch(() => { })
      .finally(() => setLoading(false));
  }, [userId]);

  const handleToggle = (type: "push" | "email", category: string, autoSave = false) => {
    setNotifications(prev => {
      const next = {
        ...prev,
        [type]: {
          ...prev[type],
          [category]: !(prev[type] as Record<string, boolean>)[category],
        },
      };
      if (autoSave) {
        fetch("/api/settings/notifications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, notifications: next }),
        }).catch(err => console.error("Failed to auto-save notification settings:", err));
      }
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await fetch("/api/settings/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, notifications }),
      });
      await showToast("Notification preferences updated.");
    } catch (err) {
      console.error("Failed to save notification settings:", err);
    } finally {
      setSaving(false);
    }
  };

  const isNormalUser = userRole === "NORMAL";

  if (isNormalUser) {
    const normalPushCategories = [
      { key: "posts", label: "New Posts", description: "When a circle user you follow shares a post" },
      { key: "stories", label: "New Stories", description: "When a circle user you follow adds a story" },
    ];
    const normalEmailCategories = [
      { key: "posts", label: "New Posts", description: "Email when a circle user you follow shares a post" },
      { key: "stories", label: "New Stories", description: "Email when a circle user you follow adds a story" },
      { key: "circleApproved", label: "Circle Request Approved", description: "Email when your circle upgrade request is approved" },
      { key: "circleDeclined", label: "Circle Request Declined", description: "Email when your circle upgrade request is declined" },
      { key: "marketing", label: "Product & Marketing", description: "Occasional product updates, tips, and offers" },
    ];

    return (
      <div className="space-y-6">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-5 h-5 text-muted animate-spin" />
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-border overflow-hidden">
              <div className="px-4 py-3 border-b border-border">
                <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Push Notifications</p>
              </div>
              <div className="divide-y divide-subtle">
                <div className="px-4 py-4 flex items-center justify-between">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">Device notifications</p>
                    <p className="text-xs text-muted mt-0.5">
                      {!isAvailable
                        ? "Push notifications are unavailable. Configure Firebase web settings to enable them."
                        : permission === "denied"
                        ? "Blocked in browser settings — allow notifications to enable"
                        : permission === "granted"
                          ? "Enabled on this device"
                          : "Not enabled on this device"}
                    </p>
                  </div>
                  {permission === "granted" ? (
                    <button
                      onClick={disable}
                      className="text-xs text-muted hover:text-accent transition-colors font-medium flex-shrink-0"
                    >
                      Disable
                    </button>
                  ) : permission === "default" && isAvailable ? (
                    <button
                      onClick={requestAndRegister}
                      disabled={isRegistering}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors disabled:opacity-50 flex-shrink-0"
                    >
                      {isRegistering ? "Enabling..." : "Enable"}
                    </button>
                  ) : null}
                </div>
                {normalPushCategories.map((cat) => (
                  <div key={cat.key} className="px-4 py-4 flex items-center justify-between hover:bg-surface-raised transition-colors">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground">{cat.label}</p>
                      <p className="text-xs text-muted mt-0.5">{cat.description}</p>
                    </div>
                    <button
                      onClick={() => handleToggle("push", cat.key, true)}
                      className={`relative w-9 h-5 rounded-full transition-colors duration-200 flex-shrink-0 ${notifications.push[cat.key as keyof typeof notifications.push] ? "bg-accent" : "bg-border"}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-background shadow-sm transition-transform duration-200 ${notifications.push[cat.key as keyof typeof notifications.push] ? "translate-x-4" : "translate-x-0"}`} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-border overflow-hidden">
              <div className="px-4 py-3 border-b border-border">
                <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Email Notifications</p>
              </div>
              <div className="divide-y divide-subtle">
                {normalEmailCategories.map((cat) => (
                  <div key={cat.key} className="px-4 py-4 flex items-center justify-between hover:bg-surface-raised transition-colors">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground">{cat.label}</p>
                      <p className="text-xs text-muted mt-0.5">{cat.description}</p>
                    </div>
                    <button
                      onClick={() => handleToggle("email", cat.key, true)}
                      className={`relative w-9 h-5 rounded-full transition-colors duration-200 flex-shrink-0 ${notifications.email[cat.key as keyof typeof notifications.email] ? "bg-accent" : "bg-border"}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-background shadow-sm transition-transform duration-200 ${notifications.email[cat.key as keyof typeof notifications.email] ? "translate-x-4" : "translate-x-0"}`} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  const categories = [
    { key: "posts", label: "New Posts", description: "When a circle user you follow shares a post" },
    { key: "stories", label: "New Stories", description: "When a circle user you follow adds a story" },
    { key: "comments", label: "Comments", description: "When someone comments on your posts" },
    { key: "likes", label: "Likes", description: "When someone likes your posts" },
    { key: "follows", label: "Follows", description: "When someone follows you" },
    { key: "messages", label: "Messages", description: "When you receive new messages" },
    { key: "circlePosts", label: "Circle Posts", description: "Posts from Circle members" },
    { key: "circleUpdates", label: "Circle Updates", description: "Important Circle announcements" },
    { key: "marketing", label: "Product & Marketing", description: "Occasional product updates, tips, and offers" },
  ];

  return (
    <div className="space-y-6">
      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-5 h-5 text-muted animate-spin" />
        </div>
      ) : (
        <>
          <div className="rounded-xl border border-border overflow-hidden">
            <div className="px-4 py-3 border-b border-border">
              <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Push Notifications</p>
            </div>
            <div className="divide-y divide-subtle">
              <div className="px-4 py-4 flex items-center justify-between">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">Device notifications</p>
                  <p className="text-xs text-muted mt-0.5">
                    {!isAvailable
                      ? "Push notifications are unavailable. Configure Firebase web settings to enable them."
                      : permission === "denied"
                      ? "Blocked in browser settings — allow notifications to enable"
                      : permission === "granted"
                        ? "Enabled on this device"
                        : "Not enabled on this device"}
                  </p>
                </div>
                {permission === "granted" ? (
                  <button
                    onClick={disable}
                    className="text-xs text-muted hover:text-accent transition-colors font-medium flex-shrink-0"
                  >
                    Disable
                  </button>
                ) : permission === "default" && isAvailable ? (
                  <button
                    onClick={requestAndRegister}
                    disabled={isRegistering}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors disabled:opacity-50 flex-shrink-0"
                  >
                    {isRegistering ? "Enabling..." : "Enable"}
                  </button>
                ) : null}
              </div>
              {categories.filter(c => c.key !== "circleUpdates" && c.key !== "marketing").map((cat) => (
                <div key={cat.key} className="px-4 py-4 flex items-center justify-between hover:bg-surface-raised transition-colors">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">{cat.label}</p>
                    <p className="text-xs text-muted mt-0.5">{cat.description}</p>
                  </div>
                  <button
                    onClick={() => handleToggle("push", cat.key, true)}
                    className={`relative w-9 h-5 rounded-full transition-colors duration-200 ${notifications.push[cat.key as keyof typeof notifications.push] ? "bg-accent" : "bg-border"}`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-background shadow-sm transition-transform duration-200 ${notifications.push[cat.key as keyof typeof notifications.push] ? "translate-x-4" : "translate-x-0"}`} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border overflow-hidden">
            <div className="px-4 py-3 border-b border-border">
              <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Email Notifications</p>
            </div>
            <div className="divide-y divide-subtle">
              {categories.filter(c => c.key !== "messages" && c.key !== "circlePosts").map((cat) => (
                <div key={cat.key} className="px-4 py-4 flex items-center justify-between hover:bg-surface-raised transition-colors">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">{cat.label}</p>
                    <p className="text-xs text-muted mt-0.5">{cat.description}</p>
                  </div>
                  <button
                    onClick={() => handleToggle("email", cat.key, true)}
                    className={`relative w-9 h-5 rounded-full transition-colors duration-200 ${notifications.email[cat.key as keyof typeof notifications.email] ? "bg-accent" : "bg-border"}`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-background shadow-sm transition-transform duration-200 ${notifications.email[cat.key as keyof typeof notifications.email] ? "translate-x-4" : "translate-x-0"}`} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// Relative time for "last synced" captions — same rounding rules as
// threadTime() in app/(main)/messages/components.tsx, duplicated locally
// since it's a few lines of date math, not worth importing across features for.
function lastSyncedLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  try {
    const diff = Date.now() - new Date(iso).getTime();
    if (diff < 60_000) return "just now";
    if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m ago`;
    if (diff < 86400_000) return `${Math.floor(diff / 3600_000)}h ago`;
    if (diff < 604800_000) return `${Math.floor(diff / 86400_000)}d ago`;
    return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
  } catch { return null; }
}

function ConnectedAccountsTab({ userId }: { userId: number }) {
  // ... rest of the code remains the same ...
  const [connections, setConnections] = useState<{ id: number; platform: string; platformHandle: string; platformAvatarUrl: string | null; active: boolean; status?: "active" | "expired" | "disconnected"; lastSyncedAt?: string | null; lastSyncError?: string | null }[]>([]);
  const [loading, setLoading] = useState(true);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const searchParams = useSearchParams();

  // Pre-connect modal state
  const [connectModal, setConnectModal] = useState<string | null>(null); // platform key
  const [handle, setHandle] = useState("");
  const [agreed, setAgreed] = useState(false);

  const load = () => {
    setLoading(true);
    fetch(`/api/social/connections?userId=${userId}`)
      .then(r => r.ok ? r.json() : { connections: [] })
      .then(d => setConnections(d.connections ?? []))
      .catch(() => { })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    const social = searchParams.get("social");
    const platform = searchParams.get("platform");
    if (social === "connected" && platform) {
      setToast(`${PLATFORMS.find(p => p.key === platform)?.label ?? platform} connected successfully`);
      setTimeout(() => setToast(null), 4000);
    } else if (social === "error") {
      setToast("Connection failed — please try again");
      setTimeout(() => setToast(null), 4000);
    }
  }, [userId]);

  const openConnectModal = (platform: string) => {
    setHandle("");
    setAgreed(false);
    setConnectModal(platform);
  };

  const handleConnect = () => {
    if (!connectModal || !agreed) return;
    // Pass handle as login_hint to OAuth — actual auth happens on the platform's page
    const hint = handle.replace(/^@/, "").trim();
    window.location.href = `/api/social/connect/${connectModal}?userId=${userId}${hint ? `&login_hint=${encodeURIComponent(hint)}` : ""}`;
  };

  const handleDisconnect = async (platform: string) => {
    setDisconnecting(platform);
    await fetch("/api/social/connections", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, platform }),
    }).catch(() => { });
    load();
    setDisconnecting(null);
  };

  const connectedMap = new Map(connections.filter(c => c.active).map(c => [c.platform, c]));
  const modalPlatform = PLATFORMS.find(p => p.key === connectModal);

  return (
    <div className="space-y-4">
      {/* Toast */}
      {toast && (
        <div className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm ${toast.includes("failed") ? "bg-accent-strong/10 text-accent" : "bg-[#22c55e]/10 text-[#22c55e]"}`}>
          {toast.includes("failed") ? <X className="w-4 h-4" /> : <Check className="w-4 h-4" />}
          {toast}
        </div>
      )}

      {/* How it works */}
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-muted" />
          <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Social Inbox</p>
        </div>
        <div className="px-4 py-4">
          <p className="text-xs text-muted leading-relaxed">
            Connect your social accounts to receive all your DMs in one place. Messages from X, Instagram, Facebook, and LinkedIn will appear in your Albiz inbox alongside regular messages.
          </p>
        </div>
      </div>

      {/* Platforms */}
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border">
          <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Connect Accounts</p>
        </div>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-muted" /></div>
        ) : (
          <div className="divide-y divide-card">
            {PLATFORMS.map(platform => {
              const conn = connectedMap.get(platform.key);
              const isConnected = !!conn;
              return (
                <div key={platform.key} className="flex items-center gap-4 px-4 py-4">
                  {/* Icon */}
                  <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: platform.bg, color: platform.color }}>
                    <platform.Icon size={18} />
                  </div>
                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-foreground">{platform.label}</span>
                      {isConnected && (
                        conn.status === "expired" ? (
                          <span className="text-[10px] font-semibold text-[#b45309] bg-[#b45309]/10 px-1.5 py-0.5 rounded-full">Needs reconnect</span>
                        ) : conn.lastSyncError ? (
                          <span className="text-[10px] font-semibold text-[#b45309] bg-[#b45309]/10 px-1.5 py-0.5 rounded-full">Sync issue</span>
                        ) : (
                          <span className="text-[10px] font-semibold text-[#22c55e] bg-[#22c55e]/10 px-1.5 py-0.5 rounded-full">Connected</span>
                        )
                      )}
                    </div>
                    {isConnected ? (
                      <>
                        <span className="text-xs text-muted">{conn.platformHandle}</span>
                        {conn.status !== "expired" && conn.lastSyncError ? (
                          <p className="text-[11px] text-[#b45309] mt-0.5 leading-snug">{conn.lastSyncError}</p>
                        ) : conn.lastSyncedAt ? (
                          <p className="text-[11px] text-muted mt-0.5">Last synced {lastSyncedLabel(conn.lastSyncedAt)}</p>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-xs text-muted">{platform.description}</span>
                    )}
                  </div>
                  {/* Action */}
                  {isConnected ? (
                    conn.status === "expired" ? (
                      <button
                        onClick={() => openConnectModal(platform.key)}
                        className="px-3 py-1.5 text-xs font-medium rounded-full bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors flex items-center gap-1.5"
                      >
                        <Link2 className="w-3 h-3" />
                        Reconnect
                      </button>
                    ) : (
                      <button
                        onClick={() => handleDisconnect(platform.key)}
                        disabled={disconnecting === platform.key}
                        className="px-3 py-1.5 text-xs font-medium rounded-full border border-border text-muted-strong hover:bg-surface-raised transition-colors disabled:opacity-50 flex items-center gap-1.5"
                      >
                        {disconnecting === platform.key ? <Loader2 className="w-3 h-3 animate-spin" /> : <X className="w-3 h-3" />}
                        Disconnect
                      </button>
                    )
                  ) : (
                    <button
                      onClick={() => openConnectModal(platform.key)}
                      className="px-3 py-1.5 text-xs font-medium rounded-full bg-accent-strong text-white hover:bg-accent-strong-hover transition-colors flex items-center gap-1.5"
                    >
                      <Link2 className="w-3 h-3" />
                      Connect
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Setup guide */}
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border">
          <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Setup</p>
        </div>
        <div className="divide-y divide-card">
          {[
            {
              step: "1",
              title: "Configure app credentials",
              desc: "Add your platform API keys to the .env file: TWITTER_CLIENT_ID, META_APP_ID, META_APP_SECRET, LINKEDIN_CLIENT_ID.",
            },
            {
              step: "2",
              title: "Register redirect URIs",
              desc: `Point each platform's redirect URI to: ${typeof window !== "undefined" ? window.location.origin : "https://yourdomain.com"}/api/social/callback/[platform]`,
            },
            {
              step: "3",
              title: "Configure webhooks",
              desc: `Set webhook URLs in each platform's developer portal: ${typeof window !== "undefined" ? window.location.origin : "https://yourdomain.com"}/api/social/webhook/[platform]`,
            },
            {
              step: "4",
              title: "Connect your accounts",
              desc: "Click Connect above to authorize Albiz to access your DMs. Messages will appear in your Albiz inbox.",
            },
          ].map((item, i, arr) => (
            <div key={item.step} className={`flex gap-3 px-4 py-3.5 ${i < arr.length - 1 ? "" : ""}`}>
              <div className="w-5 h-5 rounded-full bg-accent-strong text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">{item.step}</div>
              <div>
                <p className="text-xs font-medium text-foreground">{item.title}</p>
                <p className="text-xs text-muted mt-0.5 leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Connect modal ── */}
      {connectModal && modalPlatform && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setConnectModal(null)} />
          <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden">

            {/* Header with platform branding */}
            <div className="px-6 pt-7 pb-5 text-center">
              {/* Platform icon + live-fetched avatar */}
              <div className="flex items-center justify-center gap-3 mb-4">
                <div className="w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: modalPlatform.bg, color: modalPlatform.color }}>
                  <modalPlatform.Icon size={28} />
                </div>
                {handle.trim() && (
                  <SocialAvatar
                    platform={connectModal!}
                    handle={handle.replace(/^@/, "").trim()}
                  />
                )}
              </div>
              <p className="text-base font-semibold text-foreground">Connect {modalPlatform.label}</p>
              <p className="text-xs text-muted mt-1">
                {connectModal === "whatsapp" || connectModal === "messenger"
                  ? <>You&apos;ll securely log in via <strong className="text-foreground font-medium">Facebook</strong> — {modalPlatform.label} runs on Meta&apos;s platform and has no separate login of its own.</>
                  : <>Your credentials are entered securely on {modalPlatform.label}&apos;s page.</>}
              </p>
            </div>

            <div className="px-6 pb-6 space-y-3">
              {/* Handle / Phone */}
              <div>
                <label className="text-xs font-medium text-muted-strong block mb-1.5">
                  {connectModal === "whatsapp" ? "Phone number" : "Username or handle"}
                </label>
                <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-card border border-border focus-within:border-foreground focus-within:ring-1 focus-within:ring-foreground/10 transition-all">
                  <span className="text-muted text-sm">
                    {connectModal === "whatsapp" ? "+" : "@"}
                  </span>
                  <input
                    autoFocus
                    type={connectModal === "whatsapp" ? "tel" : "text"}
                    value={handle}
                    onChange={e => setHandle(e.target.value)}
                    placeholder={connectModal === "whatsapp" ? "91XXXXXXXXXX" : "yourhandle"}
                    className="flex-1 bg-transparent outline-none text-sm text-foreground placeholder:text-muted"
                  />
                </div>
              </div>


              {/* T&C */}
              <label className="flex items-start gap-2.5 cursor-pointer select-none group">
                <div
                  onClick={() => setAgreed(v => !v)}
                  className={`w-4 h-4 rounded flex items-center justify-center flex-shrink-0 mt-0.5 border transition-all ${agreed ? "bg-accent-strong border-accent-strong" : "border-border-strong group-hover:border-muted-strong"}`}
                >
                  {agreed && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
                </div>
                <span className="text-xs text-muted leading-relaxed">
                  I agree to the{" "}
                  <a href="/terms" target="_blank" className="text-foreground underline">Terms of Service</a>
                  {" "}and{" "}
                  <a href="/privacy" target="_blank" className="text-foreground underline">Privacy Policy</a>
                  . Albiz will access your {modalPlatform.label} messages to display them in your inbox.
                </span>
              </label>

              <button
                onClick={handleConnect}
                disabled={!handle.trim() || !agreed}
                className="w-full py-2.5 rounded-xl text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                style={{ backgroundColor: agreed && handle.trim() ? modalPlatform.color : "#a3a3a3", color: "#fff" }}
              >
                Connect to {modalPlatform.label}
              </button>

              <button onClick={() => setConnectModal(null)} className="w-full py-1.5 text-xs text-muted hover:text-muted-strong transition-colors">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const SETTINGS_INDEX = [
  { tab: "Account", section: "Account Information", keywords: ["account", "email", "username", "handle", "information", "info"] },
  { tab: "Account", section: "Profile", keywords: ["profile", "name", "avatar", "photo", "picture", "bio", "title", "job", "edit profile"] },
  { tab: "Account", section: "Language & Region", keywords: ["language", "region", "locale", "country", "timezone", "time zone", "english", "hindi", "french", "spanish"] },
  { tab: "Account", section: "Password", keywords: ["password", "change password", "reset password", "forgot password"] },
  { tab: "Account", section: "Account Management", keywords: ["sign out", "logout", "log out", "deactivate", "delete account", "account management", "close account", "suspend"] },
  { tab: "Personalization", section: "Appearance", keywords: ["theme", "dark mode", "light mode", "appearance", "display", "night mode", "colour", "color scheme"] },
  { tab: "Personalization", section: "Topics", keywords: ["topics", "interests", "content preferences", "personalization", "tech", "business", "finance", "ai", "startups", "categories", "follow topics"] },
  { tab: "Personalization", section: "Suggested for you", keywords: ["suggested", "suggestions", "people to follow", "discover", "recommendations", "who to follow"] },
  { tab: "Personalization", section: "Guided Experience", keywords: ["guided", "onboarding", "setup", "walkthrough", "experience"] },
  { tab: "Profile & Circle", section: "Your Profile", keywords: ["profile url", "public profile", "profile link", "share profile", "profile page"] },
  { tab: "Profile & Circle", section: "Custom Domain", keywords: ["domain", "custom domain", "website", "url", "dns", "custom url"] },
  { tab: "Profile & Circle", section: "Circle Membership", keywords: ["circle", "membership", "circle member", "premium", "upgrade", "circle membership", "join circle"] },
  { tab: "Privacy & Safety", section: "Muted Accounts", keywords: ["mute", "muted", "muted accounts", "silence", "hide"] },
  { tab: "Privacy & Safety", section: "Blocked Users", keywords: ["block", "blocked", "blocked users", "ban", "restrict"] },
  { tab: "Privacy & Safety", section: "Privacy", keywords: ["privacy", "safety", "visibility", "who can see", "private", "data"] },
  { tab: "Connected Accounts", section: "Social Inbox", keywords: ["social inbox", "inbox", "messages", "twitter", "linkedin", "instagram", "connected", "social"] },
  { tab: "Connected Accounts", section: "Connect Accounts", keywords: ["connect", "connected accounts", "integrations", "social media", "link accounts", "link"] },
  { tab: "Notifications", section: "Push Notifications", keywords: ["push", "push notifications", "mobile notifications", "device notifications", "alerts", "notify"] },
  { tab: "Notifications", section: "Email Notifications", keywords: ["email notifications", "email alerts", "newsletter", "digest", "email"] },
];

export default function SettingsPage() {
  const searchParams = useSearchParams();
  const initialTab = parseInt(searchParams.get("tab") || "0", 10);
  const [activeTab, setActiveTab] = useState(initialTab);
  const { signOut, currentUserId, userProfile, userRole, isSignedIn } = useContext(AuthContext);
  const router = useRouter();
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (!isSignedIn) {
      router.push("/");
    }
  }, [isSignedIn, router]);
  const [accountInfo, setAccountInfo] = useState<{ label: string; value: string }[]>([]);
  const [languageRegion, setLanguageRegion] = useState(fallbackLang);
  const [currentUser, setCurrentUser] = useState<{ name: string; handle: string; title: string; avatar: string } | null>(null);
  const [demographics, setDemographics] = useState<{ gender: string | null; birthYear: number | null } | null>(null);
  const [settingsRefetchKey, setSettingsRefetchKey] = useState(0);

  // Filter settings tabs based on user role
  const getFilteredTabs = () => {
    if (userRole === "NORMAL") {
      return settingsTabs.filter(tab =>
        tab === "Account" ||
        tab === "Personalization" ||
        tab === "Notifications" ||
        tab === "Privacy & Safety"
      );
    }
    // For other roles (CIRCLE, ADMIN, AUTHOR), show all tabs
    return settingsTabs;
  };

  const filteredTabs = getFilteredTabs();

  useEffect(() => {
    const handler = () => setSettingsRefetchKey(k => k + 1);
    window.addEventListener("albiz-profile-updated", handler);
    return () => window.removeEventListener("albiz-profile-updated", handler);
  }, []);

  useEffect(() => {
    api.getSettings(currentUserId)
      .then(data => {
        if (data.account?.length) setAccountInfo(data.account);
        if (data.language?.length) setLanguageRegion(data.language);
        if (data.user) setCurrentUser(data.user);
        if ((data as any).demographics) setDemographics((data as any).demographics);
      })
      .catch(() => { });
  }, [currentUserId, settingsRefetchKey]);

  const tabName = filteredTabs[activeTab];

  const searchResults = searchQuery.trim().length < 2 ? [] : SETTINGS_INDEX.filter(item => {
    if (!filteredTabs.includes(item.tab)) return false;
    const q = searchQuery.toLowerCase();
    return item.keywords.some(k => k.includes(q)) || item.section.toLowerCase().includes(q) || item.tab.toLowerCase().includes(q);
  }).slice(0, 6);

  const navigateToResult = (item: { tab: string }) => {
    const tabIndex = filteredTabs.indexOf(item.tab);
    if (tabIndex === -1) return;
    setActiveTab(tabIndex);
    window.history.replaceState(null, '', `?tab=${tabIndex}`);
    setShowSearch(false);
    setSearchQuery("");
  };

  return (
    <>
      <main className="flex-1 min-w-0 px-3 sm:px-4 md:px-6 bg-background overflow-y-auto">
        <div className="sticky top-0 bg-background z-30 pt-1 pb-2 md:py-4 -mx-3 px-3 md:-mx-4 md:px-4 lg:-mx-6 lg:px-6 border-b border-border md:border-b-0">
          <div className="relative flex items-center justify-between mb-2.5 md:mb-4">
            {showSearch ? (
              <div className="flex-1 flex items-center gap-2">
                <div className="flex-1 relative">
                  <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search settings..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    autoFocus
                    className="w-full pl-9 pr-4 py-2 rounded-full bg-card text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all"
                  />
                </div>
                <button
                  onClick={() => { setShowSearch(false); setSearchQuery(""); }}
                  className="p-1.5 hover:bg-card rounded-lg transition-colors"
                >
                  <X className="w-[18px] h-[18px] text-muted" />
                </button>
                {searchResults.length > 0 && (
                  <div className="absolute top-full left-0 right-0 mt-2 bg-background rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.12)] border border-border py-1 z-50">
                    {searchResults.map((item, i) => (
                      <button
                        key={i}
                        onClick={() => navigateToResult(item)}
                        className="w-full px-4 py-2.5 text-left flex items-center justify-between hover:bg-card transition-colors"
                      >
                        <span className="text-sm text-foreground">{item.section}</span>
                        <span className="text-xs text-muted ml-3 flex-shrink-0">{item.tab}</span>
                      </button>
                    ))}
                  </div>
                )}
                {searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                  <div className="absolute top-full left-0 right-0 mt-2 bg-background rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.12)] border border-border py-4 z-50 text-center">
                    <p className="text-sm text-muted">No results for &ldquo;{searchQuery}&rdquo;</p>
                  </div>
                )}
              </div>
            ) : (
              <>
                <h1 className="text-lg md:text-xl font-semibold text-foreground">Settings</h1>
                <button
                  onClick={() => setShowSearch(true)}
                  className="p-1.5 md:p-2 hover:bg-card rounded-lg transition-colors"
                >
                  <Search className="w-[18px] h-[18px] md:w-5 md:h-5 text-muted" />
                </button>
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-1 md:gap-1.5 pb-2">
            {filteredTabs.map((tab, i) => (
              <button
                key={tab}
                onClick={() => {
                  setActiveTab(i);
                  window.history.replaceState(null, '', `?tab=${i}`);
                }}
                className={`px-2.5 py-1 md:px-3 md:py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${i === activeTab
                  ? "bg-accent-strong text-white"
                  : "bg-card text-muted-strong hover:bg-card-hover border border-border"
                  }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-3 md:pt-4 pb-6">
          {tabName === "Account" && (
            <AccountTab accountInfo={accountInfo} setAccountInfo={setAccountInfo} languageRegion={languageRegion} signOut={signOut} router={router} currentUser={currentUser} setCurrentUser={setCurrentUser} currentUserId={currentUserId} userProfile={userProfile} userRole={userRole} demographics={demographics} />
          )}
          {tabName === "Personalization" && <PersonalizationTab />}
          {tabName === "Profile & Circle" && <ProfileCircleTab userId={currentUserId} currentUser={currentUser} />}
          {tabName === "Privacy & Safety" && <PrivacySafetyTab userId={currentUserId} />}
          {tabName === "Connected Accounts" && <ConnectedAccountsTab userId={currentUserId} />}
          {tabName === "Notifications" && <NotificationsTab userId={currentUserId} userRole={userRole} />}
          {tabName === "Security" && <SecurityTab userId={currentUserId} />}
          {tabName !== "Account" && tabName !== "Personalization" && tabName !== "Profile & Circle" && tabName !== "Privacy & Safety" && tabName !== "Connected Accounts" && tabName !== "Notifications" && tabName !== "Security" && (
            <div className="text-center py-16">
              <p className="text-muted text-sm">{tabName} settings coming soon.</p>
            </div>
          )}
        </div>
      </main>

      <aside className="hidden xl:flex xl:flex-col xl:w-64 2xl:w-80 overflow-y-auto flex-shrink-0 px-4 2xl:px-6 py-6 border-l border-border bg-background">
        <RecentStories />
        <SuggestedProfiles />
        <div className="flex-1 flex flex-col min-h-0">
          <AdCard />
        </div>
      </aside>
    </>
  );
}
