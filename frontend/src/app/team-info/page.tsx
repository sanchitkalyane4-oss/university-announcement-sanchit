"use client";

import { BookOpen, FileText, GraduationCap, Users } from "lucide-react";
import { useState } from "react";

const TEAM_MEMBERS = [
  { name: "Shiva Bhalke", srn: "R25EA209" },
  { name: "Varalakshmi T J", srn: "R25EA239" },
  { name: "Swayam", srn: "R25EA229" },
  { name: "Vishwa Patil", srn: "R25EA244" },
  { name: "Sanchit", srn: "R25EA203" },
];

export default function TeamInfoPage() {
  const [activeTab, setActiveTab] = useState<"team" | "report">("team");

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header + Tabs */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="p-6 sm:p-8">
          <span className="text-xs font-semibold uppercase tracking-wider text-blue-700">
            Project NOIR • Code M50 • REVA University
          </span>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Team NOIR &amp; Project Report
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            University Announcement Summarizer — CSE-AIML-D • 3rd Semester
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Team Info sections"
          className="flex border-t border-slate-200 bg-slate-50/70 px-4"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "team"}
            onClick={() => setActiveTab("team")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === "team"
                ? "border-blue-700 text-blue-700"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            <Users className="h-4 w-4" />
            Team Info
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "report"}
            onClick={() => setActiveTab("report")}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === "report"
                ? "border-blue-700 text-blue-700"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            <FileText className="h-4 w-4" />
            Project Report
          </button>
        </div>
      </div>

      {/* TAB 1: COMPLETE TEAM INFO */}
      {activeTab === "team" && (
        <div className="mt-6 space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Academic Details</h2>
                  <p className="text-xs text-slate-600">
                    School of CSE (AIML) • REVA University
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-md bg-blue-50 px-3 py-1 font-semibold text-blue-700">
                  Section: CSE-AIML-D
                </span>
                <span className="rounded-md bg-slate-100 px-3 py-1 font-semibold text-slate-700">
                  3rd Semester
                </span>
                <span className="rounded-md bg-slate-100 px-3 py-1 font-semibold text-slate-700">
                  Team: NOIR
                </span>
              </div>
            </div>

            <h3 className="mt-5 text-sm font-semibold text-slate-900">Team Members</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {TEAM_MEMBERS.map((member, index) => (
                <div
                  key={member.srn}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Member 0{index + 1}
                    </span>
                    <span className="rounded bg-blue-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-800">
                      {member.srn}
                    </span>
                  </div>
                  <p className="mt-2 text-base font-semibold text-slate-900">{member.name}</p>
                  <p className="mt-0.5 text-xs text-slate-600">CSE-AIML-D • 3rd Sem</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: COMPLETE PROJECT REPORT */}
      {activeTab === "report" && (
        <div className="mt-6 space-y-6">
          <article className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6 text-sm leading-relaxed text-slate-700">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-4">
              <BookOpen className="h-5 w-5 text-blue-700" />
              <h2 className="text-lg font-bold text-slate-900">
                Complete Project Report — University Announcement Summarizer (M50)
              </h2>
            </div>

            <section>
              <h3 className="text-base font-semibold text-slate-900">1. Abstract</h3>
              <p className="mt-2">
                University circulars are frequently published as lengthy, dense PDF documents or
                unstructured text notices, causing students to miss critical deadlines, eligibility
                criteria, and required actions. <strong>Project NOIR (M50)</strong> solves this by
                combining automated PDF text extraction, strictly grounded LLM summarization,
                role-based departmental governance, Google Calendar deadline synchronization, and
                private student communities with AI-assisted live chat.
              </p>
            </section>

            <section>
              <h3 className="text-base font-semibold text-slate-900">2. Key Objectives</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>Extract and normalize text from PDF circulars using PyMuPDF while rejecting unreadable scanned PDFs and duplicate submissions.</li>
                <li>Generate short summaries, detailed summaries, main purpose, student-friendly explanations, and actionable checklists without fabricating facts or dates.</li>
                <li>Distinguish circular publication dates from examination dates and submission deadlines.</li>
                <li>Provide 5 targeted notification sections: University-Wide, My Department, Semester &amp; Section, Placements &amp; CDC, and My Communities.</li>
                <li>Enable one-click and automatic deadline syncing to Google Calendar.</li>
                <li>Support private clubs and project teams with invite-code/link onboarding, admin approval, real-time WebSocket chat, one-shot missed-chat summarization, and AI message polishing.</li>
              </ul>
            </section>

            <section>
              <h3 className="text-base font-semibold text-slate-900">3. System Architecture</h3>
              <p className="mt-2">
                The application uses a <strong>Modular Monolith</strong> architecture:
              </p>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li><strong>Frontend:</strong> Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, TanStack Query v5, React Hook Form, Zod, and Lucide Icons.</li>
                <li><strong>Backend:</strong> Python 3.14, FastAPI, Pydantic v2, SQLAlchemy 2.x, Alembic, PyMuPDF, PyJWT (`scrypt` password hashing), `httpx`, and FastAPI WebSockets.</li>
                <li><strong>Database:</strong> Neon Managed PostgreSQL with JSONB columns across 9 Alembic migrations (`0001`–`0009`).</li>
                <li><strong>AI Engine:</strong> Dual-provider LLM integration (`gemini-3.5-flash-lite` primary with automatic fallback to OpenAI `gpt-4o-mini`), XML prompt-injection delimiters, Pydantic output validation, and sliding-window rate limiting.</li>
              </ul>
            </section>

            <section>
              <h3 className="text-base font-semibold text-slate-900">
                4. Role-Based Governance &amp; Security
              </h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li><strong>Super Admin:</strong> Bootstrapped from environment variables; creates/removes Department &amp; General Admins and can purge user accounts and related records.</li>
                <li><strong>Department Admins (e.g., CSE_AIML, CSE_AIDS):</strong> Locked to their own branch for publishing notices and viewing their department&apos;s student directory.</li>
                <li><strong>General Admin:</strong> Manages University-Wide and Placements &amp; CDC announcements.</li>
                <li><strong>Community Admins (Team Leads / Club Managers):</strong> Create private communities with `NOIR-XXXXXX` invite codes, approve/reject student join requests, and moderate community chat.</li>
                <li><strong>Students:</strong> Sign in via Google OAuth or email/password, view targeted notices, sync deadlines to Google Calendar, ask grounded Q&amp;A, and participate in approved communities.</li>
              </ul>
            </section>

            <section>
              <h3 className="text-base font-semibold text-slate-900">
                5. Database Tables Implemented
              </h3>
              <p className="mt-2 font-mono text-xs text-slate-600">
                announcements • ai_summaries • users • communities • community_memberships •
                community_messages • community_chat_cursors
              </p>
            </section>

            <section>
              <h3 className="text-base font-semibold text-slate-900">6. Testing &amp; Quality Assurance</h3>
              <p className="mt-2">
                Verified with a 14-test `pytest` backend integration suite covering PDF validation,
                scanned-PDF rejection, duplicate detection, AI error/malformed-JSON handling, search
                and filtering, draft workflows, grounded Q&amp;A, role-based communities, WebSocket
                chat summarization/assist, Google Calendar `.ics` feed, academic profile
                onboarding, and Department/Super Admin isolation, alongside TypeScript strict
                typechecking (`tsc --noEmit`).
              </p>
            </section>
          </article>
        </div>
      )}
    </div>
  );
}
