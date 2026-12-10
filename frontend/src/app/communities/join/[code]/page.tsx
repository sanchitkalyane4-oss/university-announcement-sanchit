"use client";

import { CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ErrorState } from "@/components/states";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function JoinCommunityByLinkPage() {
  const params = useParams<{ code: string }>();
  const code = decodeURIComponent(params?.code || "").toUpperCase();
  const { user, loading } = useAuth();
  const [joinedCommunityName, setJoinedCommunityName] = useState<string | null>(null);

  const joinMutation = useMutation({
    mutationFn: () => api.communities.join(code),
    onSuccess: (res) => {
      setJoinedCommunityName(res.community.name);
    },
  });

  if (loading) return null;

  return (
    <div className="mx-auto max-w-lg px-4 py-14 sm:px-6">
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-700">
          <KeyRound className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-slate-900">Community Invitation</h1>
        <p className="mt-2 text-sm text-slate-600">
          Invite Code:{" "}
          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-900">
            {code}
          </span>
        </p>

        {!user ? (
          <div className="mt-6 space-y-3">
            <p className="text-xs text-slate-500">
              Please sign in or register first to request access to this private community.
            </p>
            <div className="flex justify-center gap-3">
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
                Register
              </Link>
            </div>
          </div>
        ) : joinedCommunityName ? (
          <div className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
            <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-600" />
            <p className="mt-2 font-semibold">
              Join request submitted for &ldquo;{joinedCommunityName}&rdquo;!
            </p>
            <p className="mt-1">
              You will be able to enter once the Community Admin approves your request.
            </p>
            <Link
              href="/communities"
              className="mt-4 inline-block rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800"
            >
              Back to Communities
            </Link>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {joinMutation.isError && (
              <ErrorState
                title="Could not submit join request"
                message={joinMutation.error.message}
              />
            )}
            <button
              type="button"
              onClick={() => joinMutation.mutate()}
              disabled={joinMutation.isPending}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {joinMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Request to Join Community
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
