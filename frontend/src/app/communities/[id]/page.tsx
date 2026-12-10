"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  Bell,
  Check,
  Copy,
  FileUp,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Sparkles,
  Type,
  UserCheck,
  Users,
  UserX,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type DragEvent } from "react";
import { useForm } from "react-hook-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CategoryBadge, PriorityBadge } from "@/components/badges";
import { CommunityChat } from "@/components/community-chat";
import { EmptyState, ErrorState, LoadingSkeleton } from "@/components/states";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { manualTextSchema, type ManualTextFormValues } from "@/lib/schemas";

type ActiveTab = "notifications" | "chat" | "members";

export default function CommunityWorkspacePage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, loading: authLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<ActiveTab>("notifications");
  const [showPostForm, setShowPostForm] = useState(false);
  const [copiedType, setCopiedType] = useState<"code" | "link" | null>(null);
  const [postMode, setPostMode] = useState<"pdf" | "text">("text");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ManualTextFormValues>({
    resolver: zodResolver(manualTextSchema),
    defaultValues: { title: "", text: "" },
  });

  const detailQuery = useQuery({
    queryKey: ["community-detail", id],
    queryFn: () => api.communities.get(id),
    enabled: Boolean(id && user),
  });

  const announcementsQuery = useQuery({
    queryKey: ["community-announcements", id],
    queryFn: () => api.listAnnouncements({ community_id: id, page: 1, page_size: 30 }),
    enabled: Boolean(id && user && detailQuery.data?.status === "approved"),
  });

  const chatMetaQuery = useQuery({
    queryKey: ["community-chat", id],
    queryFn: () => api.chat.messages(id),
    enabled: Boolean(id && user && detailQuery.data?.status === "approved"),
  });

  const isCommunityAdmin = detailQuery.data?.member_role === "admin";

  const requestsQuery = useQuery({
    queryKey: ["community-requests", id],
    queryFn: () => api.communities.requests(id),
    enabled: Boolean(id && isCommunityAdmin),
  });

  const decideMutation = useMutation({
    mutationFn: ({
      membershipId,
      action,
    }: {
      membershipId: string;
      action: "approve" | "reject";
    }) => api.communities.decideRequest(id, membershipId, action),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["community-requests", id] });
    },
  });

  const regenMutation = useMutation({
    mutationFn: () => api.communities.regenerateCode(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["community-detail", id] });
    },
  });

  const copyText = (text: string, type: "code" | "link") => {
    navigator.clipboard?.writeText(text);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 2000);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const f = e.dataTransfer.files?.[0] || null;
    if (f && (f.name.toLowerCase().endsWith(".pdf") || f.type === "application/pdf")) {
      setSelectedFile(f);
      setPostError(null);
    } else {
      setPostError("Please select a valid PDF file.");
    }
  };

  const handlePdfPublish = async () => {
    if (!selectedFile) return;
    setPostError(null);
    setIsPosting(true);
    try {
      const created = await api.uploadPdf(selectedFile, true, true, id);
      setSelectedFile(null);
      setShowPostForm(false);
      queryClient.invalidateQueries({ queryKey: ["community-announcements", id] });
      router.push(`/announcements/${created.id}`);
    } catch (err) {
      setPostError(err instanceof Error ? err.message : "Failed to publish PDF.");
    } finally {
      setIsPosting(false);
    }
  };

  const onSubmitText = async (values: ManualTextFormValues) => {
    setPostError(null);
    setIsPosting(true);
    try {
      const created = await api.submitText({
        title: values.title?.trim() || undefined,
        text: values.text,
        auto_summarize: true,
        is_published: true,
        community_id: id,
      });
      reset();
      setShowPostForm(false);
      queryClient.invalidateQueries({ queryKey: ["community-announcements", id] });
      router.push(`/announcements/${created.id}`);
    } catch (err) {
      setPostError(err instanceof Error ? err.message : "Failed to publish notice.");
    } finally {
      setIsPosting(false);
    }
  };

  if (authLoading || detailQuery.isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <ErrorState
          title="Authentication Required"
          message="Please sign in to access this private community."
        />
        <Link
          href="/login"
          className="mt-4 inline-block rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <ErrorState
          title="Access Denied"
          message={
            detailQuery.error?.message ||
            "You must be an approved member to view this community."
          }
        />
      </div>
    );
  }

  const { community } = detailQuery.data;
  const joinLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/communities/join/${community.invite_code}`
      : `/communities/join/${community.invite_code}`;

  const noticesCount = announcementsQuery.data?.total ?? 0;
  const unreadCount = chatMetaQuery.data?.unread_count ?? 0;
  const pendingCount =
    requestsQuery.data?.filter((r) => r.status === "pending").length ?? 0;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        href="/communities"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Communities
      </Link>

      {/* Compact Header + Tab Switcher */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-white">
        <div className="p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              {community.category}
            </span>
            <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
              {isCommunityAdmin ? "Community Admin" : "Approved Member"}
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{community.name}</h1>
          {community.description && (
            <p className="mt-1 text-sm text-slate-600">{community.description}</p>
          )}
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Community sections"
          className="flex flex-wrap border-t border-slate-200 bg-slate-50/70 px-4"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "notifications"}
            onClick={() => setActiveTab("notifications")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === "notifications"
                ? "border-blue-700 text-blue-700"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            <Bell className="h-4 w-4" />
            Notifications
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
              {noticesCount}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "chat"}
            onClick={() => setActiveTab("chat")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === "chat"
                ? "border-blue-700 text-blue-700"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            Live Chat
            {unreadCount > 0 && (
              <span className="rounded-full bg-blue-700 px-2 py-0.5 text-[11px] font-semibold text-white">
                {unreadCount} unread
              </span>
            )}
          </button>

          {isCommunityAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "members"}
              onClick={() => setActiveTab("members")}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                activeTab === "members"
                  ? "border-blue-700 text-blue-700"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <Users className="h-4 w-4" />
              Members &amp; Invite
              {pendingCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                  {pendingCount} pending
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: NOTIFICATIONS RECEIVED */}
      {activeTab === "notifications" && (
        <div className="mt-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Notifications &amp; Circulars Received
              </h2>
              <p className="text-xs text-slate-500">
                Official notices and AI-summarized updates shared inside {community.name}.
              </p>
            </div>
            {isCommunityAdmin && (
              <button
                type="button"
                onClick={() => setShowPostForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                {showPostForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {showPostForm ? "Close Form" : "Post New Notice"}
              </button>
            )}
          </div>

          {isCommunityAdmin && showPostForm && (
            <section className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Push New Community Notice
                </h3>
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
                  <button
                    type="button"
                    onClick={() => setPostMode("text")}
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                      postMode === "text" ? "bg-blue-700 text-white" : "text-slate-600"
                    }`}
                  >
                    <Type className="h-3.5 w-3.5" />
                    Text
                  </button>
                  <button
                    type="button"
                    onClick={() => setPostMode("pdf")}
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                      postMode === "pdf" ? "bg-blue-700 text-white" : "text-slate-600"
                    }`}
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    PDF
                  </button>
                </div>
              </div>

              {postError && <p className="mt-3 text-xs text-red-600">{postError}</p>}

              {postMode === "text" ? (
                <form onSubmit={handleSubmit(onSubmitText)} className="mt-4 space-y-3">
                  <input
                    type="text"
                    placeholder="Title (optional — AI detects automatically)"
                    {...register("title")}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                  <textarea
                    rows={4}
                    placeholder="Paste your club/team announcement here..."
                    {...register("text")}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                  {errors.text && (
                    <p className="text-xs text-red-600">{errors.text.message}</p>
                  )}
                  <button
                    type="submit"
                    disabled={isPosting}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
                  >
                    {isPosting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {isPosting ? "Summarizing..." : "Post & Summarize"}
                  </button>
                </form>
              ) : (
                <div className="mt-4 space-y-3">
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={handleDrop}
                    className={`rounded-lg border-2 border-dashed p-6 text-center text-xs ${
                      dragActive ? "border-blue-600 bg-blue-50" : "border-slate-300 bg-slate-50"
                    }`}
                  >
                    <p className="font-medium text-slate-800">
                      {selectedFile ? selectedFile.name : "Drag and drop a PDF notice"}
                    </p>
                    <label className="mt-2 inline-block cursor-pointer rounded border border-slate-300 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-100">
                      Browse PDF
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        className="sr-only"
                        onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                  {selectedFile && (
                    <button
                      type="button"
                      onClick={handlePdfPublish}
                      disabled={isPosting}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
                    >
                      {isPosting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {isPosting ? "Summarizing..." : "Publish PDF Notice"}
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {announcementsQuery.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : !announcementsQuery.data || announcementsQuery.data.items.length === 0 ? (
            <EmptyState
              title="No notifications received yet"
              description="Official notices posted by the Community Admin will appear here for approved members."
            />
          ) : (
            <div className="space-y-3">
              {announcementsQuery.data.items.map((item) => (
                <Link
                  key={item.id}
                  href={`/announcements/${item.id}`}
                  className="block rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PriorityBadge priority={item.priority} />
                      <CategoryBadge category={item.category} />
                    </div>
                    <span className="text-xs text-slate-500">
                      {new Date(item.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-base font-semibold text-slate-900">{item.title}</h3>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                    {item.ai_summary?.short_summary || item.original_text}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DEDICATED LIVE CHAT */}
      {activeTab === "chat" && (
        <div className="mt-6">
          <CommunityChat communityId={id} />
        </div>
      )}

      {/* TAB 3: MEMBERS & INVITE (COMMUNITY ADMIN) */}
      {activeTab === "members" && isCommunityAdmin && (
        <div className="mt-6 space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">Invite Code &amp; Join Link</h2>
            <p className="mt-1 text-xs text-slate-500">
              Share this code or link with students; they will still require your approval below.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <code className="rounded border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono font-semibold text-blue-700">
                {community.invite_code}
              </code>
              <button
                type="button"
                onClick={() => copyText(community.invite_code, "code")}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
              >
                {copiedType === "code" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedType === "code" ? "Copied" : "Copy Code"}
              </button>
              <button
                type="button"
                onClick={() => copyText(joinLink, "link")}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
              >
                {copiedType === "link" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedType === "link" ? "Link Copied" : "Copy Join Link"}
              </button>
              <button
                type="button"
                onClick={() => regenMutation.mutate()}
                disabled={regenMutation.isPending}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${regenMutation.isPending ? "animate-spin" : ""}`}
                />
                New Code
              </button>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">
              Member Approvals &amp; Roster
            </h2>
            {requestsQuery.isLoading ? (
              <LoadingSkeleton rows={2} />
            ) : !requestsQuery.data || requestsQuery.data.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">No members yet.</p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {requestsQuery.data.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{req.user_name}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          req.status === "approved"
                            ? "bg-emerald-100 text-emerald-800"
                            : req.status === "pending"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-red-100 text-red-800"
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-500">{req.user_email}</p>
                    {req.member_role !== "admin" && req.status === "pending" && (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            decideMutation.mutate({
                              membershipId: req.id,
                              action: "approve",
                            })
                          }
                          disabled={decideMutation.isPending}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-emerald-700 px-2 py-1.5 font-medium text-white hover:bg-emerald-800"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            decideMutation.mutate({
                              membershipId: req.id,
                              action: "reject",
                            })
                          }
                          disabled={decideMutation.isPending}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-red-300 bg-white px-2 py-1.5 font-medium text-red-700 hover:bg-red-50"
                        >
                          <UserX className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
