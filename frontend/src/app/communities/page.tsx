"use client";

import {
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  Lock,
  PlusCircle,
  Users,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EmptyState, ErrorState, LoadingSkeleton } from "@/components/states";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function CommunitiesPage() {
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();

  const [inviteCode, setInviteCode] = useState("");
  const [joinFeedback, setJoinFeedback] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newCat, setNewCat] = useState<"Club" | "Project Team" | "Department" | "Other">("Club");
  const [createError, setCreateError] = useState<string | null>(null);

  const myQuery = useQuery({
    queryKey: ["my-communities"],
    queryFn: api.communities.my,
    enabled: Boolean(user),
  });

  const joinMutation = useMutation({
    mutationFn: (code: string) => api.communities.join(code),
    onSuccess: (res) => {
      setJoinError(null);
      setJoinFeedback(
        `Join request sent to "${res.community.name}". Waiting for Community Admin approval.`
      );
      setInviteCode("");
      queryClient.invalidateQueries({ queryKey: ["my-communities"] });
    },
    onError: (err: Error) => {
      setJoinFeedback(null);
      setJoinError(err.message);
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.communities.create({
        name: newName,
        description: newDesc || undefined,
        category: newCat,
      }),
    onSuccess: () => {
      setCreateError(null);
      setNewName("");
      setNewDesc("");
      queryClient.invalidateQueries({ queryKey: ["my-communities"] });
    },
    onError: (err: Error) => {
      setCreateError(err.message);
    },
  });

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    joinMutation.mutate(inviteCode.trim());
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (newName.trim().length < 3) return;
    createMutation.mutate();
  };

  if (authLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <LoadingSkeleton rows={3} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-700">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">Private Student Communities</h1>
          <p className="mt-2 text-sm text-slate-600">
            Sign in as a Student, Team Lead, or Club Manager to join private communities with an
            invite code or manage member approvals.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/login"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Create Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const canCreate = user.role === "community_admin" || user.role === "college_admin";

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Private Student Communities
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Join clubs, project teams, or department groups using an invite code or shareable link.
          Membership requires Community Admin approval.
        </p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* Join by Invite Code */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-blue-700" />
            <h2 className="text-base font-semibold text-slate-900">Join with Invite Code</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Enter the unique code shared by your Team Lead or Club Manager (e.g. NOIR-8K2P4A).
          </p>

          <form onSubmit={handleJoin} className="mt-4 flex gap-2">
            <input
              type="text"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              placeholder="NOIR-XXXXXX"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase tracking-wider focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={joinMutation.isPending || inviteCode.trim().length < 4}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-40"
            >
              {joinMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Request Join
            </button>
          </form>

          {joinFeedback && (
            <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              {joinFeedback}
            </p>
          )}
          {joinError && <p className="mt-3 text-xs text-red-600">{joinError}</p>}
        </div>

        {/* Create Community (Community Admin Only) */}
        {canCreate ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-2">
              <PlusCircle className="h-4 w-4 text-blue-700" />
              <h2 className="text-base font-semibold text-slate-900">
                Create Private Community
              </h2>
            </div>
            <form onSubmit={handleCreate} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  minLength={3}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Community Name (e.g. AIML Club)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
                <select
                  value={newCat}
                  onChange={(e) =>
                    setNewCat(
                      e.target.value as "Club" | "Project Team" | "Department" | "Other"
                    )
                  }
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="Club">Club</option>
                  <option value="Project Team">Project Team</option>
                  <option value="Department">Department</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Short description (optional)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
              {createError && <p className="text-xs text-red-600">{createError}</p>}
              <button
                type="submit"
                disabled={createMutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
              >
                {createMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Create &amp; Generate Invite Code
              </button>
            </form>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 flex flex-col justify-center">
            <h2 className="text-sm font-semibold text-slate-900">Student Account</h2>
            <p className="mt-1 text-xs text-slate-600">
              You are signed in as a Student. Use an invite code or join link from your Team Lead
              or Club Manager to request access to a private community.
            </p>
          </div>
        )}
      </div>

      {/* My Communities List */}
      <div className="mt-8">
        <h2 className="text-base font-semibold text-slate-900">Your Communities</h2>
        <div className="mt-3">
          {myQuery.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : myQuery.isError ? (
            <ErrorState
              title="Could not load communities"
              message={myQuery.error.message}
              onRetry={() => myQuery.refetch()}
            />
          ) : !myQuery.data || myQuery.data.length === 0 ? (
            <EmptyState
              title="No communities yet"
              description="Join a private community with an invite code above or create one if you are a Team Lead / Club Manager."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {myQuery.data.map((item) => {
                const isApproved = item.status === "approved";
                return (
                  <div
                    key={item.community.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {item.community.category}
                        </span>
                        {item.status === "approved" ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approved
                          </span>
                        ) : item.status === "pending" ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                            <Clock className="h-3.5 w-3.5" />
                            Pending Approval
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
                            <XCircle className="h-3.5 w-3.5" />
                            Rejected
                          </span>
                        )}
                      </div>

                      <h3 className="mt-3 text-base font-semibold text-slate-900">
                        {item.community.name}
                      </h3>
                      {item.community.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                          {item.community.description}
                        </p>
                      )}
                      {item.member_role === "admin" && (
                        <p className="mt-2 text-[11px] font-mono text-blue-700">
                          Code: {item.community.invite_code}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100">
                      {isApproved ? (
                        <Link
                          href={`/communities/${item.community.id}`}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                        >
                          <Users className="h-3.5 w-3.5" />
                          {item.member_role === "admin"
                            ? "Open & Manage Community"
                            : "Open Community"}
                        </Link>
                      ) : (
                        <span className="block text-center text-xs text-slate-500">
                          {item.status === "pending"
                            ? "Waiting for Community Admin approval"
                            : "Access declined by Community Admin"}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
