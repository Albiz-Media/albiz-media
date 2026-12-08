"use client";

import { useState, useEffect, useContext } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Check, ArrowRight, X, Sparkles, Laptop, Briefcase, Bot, Rocket, TrendingUp, Palette, Megaphone, FlaskConical, Heart, Film, Trophy, Landmark, Brush, BarChart3, Globe, Zap, HeartPulse, Music, Radio } from "lucide-react";
import { AuthContext } from "@/app/lib/contexts";
import { api } from "@/app/lib/api";
import { showToast } from "@/app/lib/capacitor";
import { VerifiedBadge } from "@/app/lib/shared-components";
import { Avatar } from "@/app/components/Avatar";

const topicIcons: Record<string, React.ComponentType<{ className?: string }>> = {
  tech: Laptop,
  business: Briefcase,
  ai: Bot,
  startups: Rocket,
  finance: TrendingUp,
  crypto: TrendingUp,
  science: FlaskConical,
  politics: Landmark,
  design: Brush,
  marketing: Megaphone,
  technology: Laptop,
  economy: BarChart3,
  world: Globe,
  health: HeartPulse,
  entertainment: Film,
  sports: Trophy,
  news: Radio,
  energy: Zap,
  ai_ml: Bot,
};

interface OnboardModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function OnboardModal({ isOpen, onClose }: OnboardModalProps) {
  const router = useRouter();
  const { currentUserId, isSignedIn } = useContext(AuthContext);
  const [step, setStep] = useState<"profile" | "topics" | "people">("profile");
  const [gender, setGender] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [selectedTopics, setSelectedTopics] = useState<Set<string>>(new Set());
  const [followedUsers, setFollowedUsers] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [availableTopics, setAvailableTopics] = useState<any[]>([]);
  const [suggestedPeople, setSuggestedPeople] = useState<any[]>([]);
  const [loadingTopics, setLoadingTopics] = useState(true);
  const [loadingPeople, setLoadingPeople] = useState(true);
  const [topicFilter, setTopicFilter] = useState("");

  useEffect(() => {
    if (isOpen && currentUserId) {
      setStep("profile");
      setGender("");
      setBirthYear("");
      setFollowedUsers(new Set());
      setTopicFilter("");
      
      // Fetch available topics
      setLoadingTopics(true);
      fetch("/api/topics")
        .then(res => res.json())
        .then(data => {
          setAvailableTopics(data);
          setLoadingTopics(false);
        })
        .catch(() => {
          setAvailableTopics([]);
          setLoadingTopics(false);
        });

      // Fetch suggested people and current following list
      setLoadingPeople(true);
      Promise.all([
        fetch(`/api/users/suggested?currentUserId=${currentUserId}`).then(res => res.json()),
        api.getFollowing(currentUserId)
      ])
        .then(([suggested, following]) => {
          setSuggestedPeople(suggested);
          // Pre-populate followedUsers with people they already follow among suggested
          const alreadyFollowing = new Set<number>();
          const followingSet = new Set(following);
          suggested.forEach((p: any) => {
            if (followingSet.has(p.id)) alreadyFollowing.add(p.id);
          });
          setFollowedUsers(alreadyFollowing);
          setLoadingPeople(false);
        })
        .catch(() => {
          setSuggestedPeople([]);
          setLoadingPeople(false);
        });

      // Fetch existing user interests
      fetch(`/api/interests?userId=${currentUserId}`)
        .then(res => res.json())
        .then(data => {
          if (data && data.length > 0) {
            setSelectedTopics(new Set(data));
          } else {
            setSelectedTopics(new Set());
          }
        })
        .catch(() => setSelectedTopics(new Set()));
    }
  // `onClose` deliberately excluded: it's never called in this effect, and
  // both callers pass a fresh inline arrow function on every render, so
  // including it here reset the whole wizard back to "profile" the moment
  // anything else on the page re-rendered — e.g. clicking Continue on this
  // very step dispatches "albiz-profile-updated", which the Settings page
  // listens for and re-renders on, which was enough to snap step/gender/
  // birthYear straight back to their initial values.
  }, [isOpen, currentUserId]);

  const toggleTopic = (id: string) => {
    setSelectedTopics(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleFollow = (userId: number) => {
    setFollowedUsers(prev => {
      const next = new Set(prev);
      if (next.has(userId)) {
        next.delete(userId);
      } else {
        next.add(userId);
      }
      return next;
    });
  };

  const handleContinue = async () => {
    if (step === "profile") {
      setSaving(true);
      try {
        await fetch("/api/user/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            gender,
            birthYear: birthYear ? parseInt(birthYear, 10) : null,
          }),
        });
        window.dispatchEvent(new CustomEvent("albiz-profile-updated"));
      } catch (err) {
        console.error("Profile save failed:", err);
      } finally {
        setSaving(false);
      }
      setStep("topics");
    } else if (step === "topics") {
      setStep("people");
    } else {
      setSaving(true);
      try {
        if (currentUserId) {
          await fetch("/api/interests", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId: currentUserId,
              interests: Array.from(selectedTopics),
            }),
          });

          const currentFollowing = await api.getFollowing(currentUserId);
          const currentSet = new Set(currentFollowing);

          // UX-38: api.follow/unfollow now reject on an HTTP error (a 429 from
          // the follow rate limiter is realistic when onboarding follows
          // several accounts at once). Keep each one best-effort so one
          // failure cannot discard the interests the user just picked, and
          // report once at the end rather than failing silently.
          let followFailures = 0;

          for (const userId of followedUsers) {
            if (!currentSet.has(userId)) {
              try {
                await api.follow(currentUserId, userId);
              } catch {
                followFailures += 1;
              }
            }
          }

          for (const person of suggestedPeople) {
            if (currentSet.has(person.id) && !followedUsers.has(person.id)) {
              try {
                await api.unfollow(currentUserId, person.id);
              } catch {
                followFailures += 1;
              }
            }
          }

          if (followFailures > 0) {
            showToast(
              followFailures === 1
                ? "One account could not be followed — you can try again from their profile."
                : `${followFailures} accounts could not be followed — you can try again from their profiles.`
            );
          }
        }

        window.dispatchEvent(new CustomEvent("albiz-interests-updated"));
        onClose();
      } catch (err) {
        console.error("Onboarding save failed:", err);
      } finally {
        setSaving(false);
      }
    }
  };

  const handleSkip = () => {
    onClose();
  };

  if (!isOpen || !isSignedIn || typeof document === "undefined") return null;

  // Portal to <body>: this is rendered deep inside page content (e.g. the
  // Settings page), and a mandatory full-screen modal can't risk inheriting
  // an ancestor's stacking/containing-block quirks — a `fixed` element only
  // spans the true viewport when nothing between it and <body> applies a
  // transform/filter. Matches the same pattern already used for the create
  // menu in app/(main)/layout.tsx.
  return createPortal(
    <div className="fixed inset-0 z-[300] flex items-center justify-center">
      {/* Backdrop — dismissible on every step, same as the close button */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={handleSkip}
      />

      {/* Modal */}
      <div className="relative w-full max-w-lg mx-4 bg-background rounded-2xl shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden">
        {/* Close button — available on every step; the profile step used to
            hide this (treating Gender/Birth Year as mandatory), which left
            no way to back out of the wizard at all without a page refresh. */}
        <button
          onClick={handleSkip}
          className="absolute top-4 right-4 p-2 rounded-full hover:bg-card transition-colors z-10 min-touch-target"
        >
          <X className="w-5 h-5 text-muted" />
        </button>

        <div className="p-6 overflow-y-auto flex-1 min-h-0">
          {/* Header */}
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center mx-auto mb-4">
              <Sparkles className="w-6 h-6 text-accent" />
            </div>
            <h1 className="text-2xl font-semibold text-foreground mb-2 tracking-tight">
              {step === "profile"
                ? "Tell us about yourself"
                : step === "topics"
                ? "What are you interested in?"
                : "Follow people to get started"}
            </h1>
            <p className="text-muted text-sm max-w-md mx-auto">
              {step === "profile"
                ? "This helps us tailor your experience"
                : step === "topics"
                ? "Select topics you'd like to see in your feed"
                : "Follow interesting people to personalize your experience"}
            </p>
          </div>

          {/* Progress indicator */}
          <div className="flex items-center justify-center gap-3 mb-6">
            <div className="flex items-center gap-2">
              <div className={`h-2 rounded-full transition-all duration-300 ${step === "profile" ? "bg-accent w-10" : "bg-accent w-8"}`} />
              <div className={`h-2 rounded-full transition-all duration-300 ${step === "topics" ? "bg-accent w-10" : step === "people" ? "bg-accent w-8" : "bg-border w-8"}`} />
              <div className={`h-2 rounded-full transition-all duration-300 ${step === "people" ? "bg-accent w-10" : "bg-border w-8"}`} />
            </div>
          </div>

          {/* Content */}
          {step === "profile" ? (
            <div className="space-y-5 mb-6">
              <div>
                <label className="block text-xs font-semibold text-muted-strong mb-2 tracking-wide uppercase">
                  Gender <span className="text-accent">*</span>
                </label>
                <div className="flex gap-2">
                  {[
                    { value: "male", label: "Male" },
                    { value: "female", label: "Female" },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setGender(option.value)}
                      className={`py-3 px-4 rounded-xl border-2 text-sm font-medium transition-all duration-150 text-left ${
                        gender === option.value
                          ? "border-accent-strong bg-accent-strong/10 text-accent"
                          : "border-subtle text-muted-strong hover:border-border-strong"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-strong mb-2 tracking-wide uppercase">
                  Birth year <span className="text-accent">*</span>
                </label>
                <div className="relative">
                  <select
                    value={birthYear}
                    onChange={(e) => setBirthYear(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-border text-sm focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-all text-foreground bg-background appearance-none cursor-pointer"
                  >
                    <option value="" disabled>Select your birth year</option>
                    {Array.from(
                      { length: new Date().getFullYear() - 1950 + 1 },
                      (_, i) => new Date().getFullYear() - i
                    ).map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                  <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none">
                    <svg className="w-4 h-4 text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                  </div>
                </div>
              </div>
            </div>
          ) : step === "topics" ? (
            <>
              {/* Search/Filter input */}
              <div className="mb-4">
                <input
                  type="text"
                  placeholder="Search topics..."
                  value={topicFilter}
                  onChange={(e) => setTopicFilter(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-border text-sm focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-all"
                />
              </div>
              
              {loadingTopics ? (
                <div className="flex items-center justify-center py-12">
                  <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3 mb-6">
                  {availableTopics
                    .filter(topic => 
                      topic.label.toLowerCase().includes(topicFilter.toLowerCase()) ||
                      topic.id.toLowerCase().includes(topicFilter.toLowerCase())
                    )
                    .map((topic) => {
                      const isSelected = selectedTopics.has(topic.id);
                      const IconComponent = topicIcons[topic.id];
                      return (
                        <button
                          key={topic.id}
                          onClick={() => toggleTopic(topic.id)}
                          className={`group p-3 rounded-xl border-2 transition-all duration-200 text-left ${
                            isSelected
                              ? "border-accent-strong bg-accent-strong/10"
                              : "border-subtle hover:border-border-strong hover:bg-surface-raised"
                          }`}
                        >
                          <div className="flex items-start justify-between mb-2">
                            {IconComponent && <IconComponent className="w-6 h-6 text-foreground" />}
                            {isSelected && (
                              <div className="w-5 h-5 rounded-full bg-accent flex items-center justify-center shadow-sm">
                                <Check className="w-3 h-3 text-white" strokeWidth={3} />
                              </div>
                            )}
                          </div>
                          <p className={`text-xs font-semibold leading-tight ${isSelected ? "text-accent" : "text-foreground group-hover:text-muted-strong"}`}>
                            {topic.label}
                          </p>
                        </button>
                      );
                    })}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3 mb-6 max-h-[300px] overflow-y-auto pr-2">
              {loadingPeople ? (
                <div className="flex items-center justify-center py-12">
                  <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
                </div>
              ) : suggestedPeople.length === 0 ? (
                <div className="text-center py-8 text-muted text-sm">
                  No suggested users available
                </div>
              ) : (
                suggestedPeople.map((person) => {
                const isFollowing = followedUsers.has(person.id);
                return (
                  <div
                    key={person.id}
                    className="flex items-center justify-between p-3 rounded-xl border border-subtle hover:border-border hover:shadow-sm transition-all duration-200 bg-background"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar src={person.avatar} name={person.name} alt={person.name} size={48} className="ring-2 ring-subtle" />
                      <div>
                        <div className="flex items-center gap-1">
                          <span className="font-semibold text-foreground text-sm">{person.name}</span>
                          {person.verified && <VerifiedBadge />}
                        </div>
                        <p className="text-xs text-muted font-medium">{person.title}</p>
                        <p className="text-[10px] text-muted">@{person.handle}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => toggleFollow(person.id)}
                      className={`px-4 py-2 rounded-full text-xs font-semibold transition-all duration-200 ${
                        isFollowing
                          ? "bg-card text-foreground border border-border hover:bg-border"
                          : "bg-accent-strong text-white hover:bg-accent-strong-hover hover:shadow-md"
                      }`}
                    >
                      {isFollowing ? "Following" : "Follow"}
                    </button>
                  </div>
                );
              })
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col gap-2 pt-4 border-t border-subtle">
            <button
              onClick={handleContinue}
              disabled={
                saving ||
                (step === "profile" && (!gender || !birthYear || parseInt(birthYear, 10) < 1900 || parseInt(birthYear, 10) > new Date().getFullYear())) ||
                (step === "topics" && selectedTopics.size === 0)
              }
              className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-accent-strong text-white rounded-xl text-sm font-semibold hover:bg-accent-strong-hover transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? "Saving..." : step === "people" ? "Get Started" : "Continue"}
              {!saving && step !== "people" && <ArrowRight className="w-4 h-4" />}
            </button>
            {step !== "profile" && (
              <button
                onClick={handleSkip}
                className="w-full py-2.5 text-sm font-medium text-muted hover:text-foreground transition-colors rounded-xl hover:bg-surface-raised"
              >
                Skip for now
              </button>
            )}
          </div>

          {step === "topics" && selectedTopics.size > 0 && (
            <p className="text-center text-sm text-accent font-medium mt-2">
              {selectedTopics.size} topic{selectedTopics.size !== 1 ? "s" : ""} selected
            </p>
          )}

          {step === "people" && followedUsers.size > 0 && (
            <p className="text-center text-sm text-accent font-medium mt-2">
              {followedUsers.size} person{followedUsers.size !== 1 ? "s" : ""} to follow
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
