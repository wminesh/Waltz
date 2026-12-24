import type Database from "better-sqlite3";
import type { EntityMeta, EntityType, ProjectHorizon } from "./types";

interface SeedEntity {
  id: string;
  type: EntityType;
  title: string;
  body: string;
  status: string;
  horizon: ProjectHorizon;
  quarter: string;
  meta: EntityMeta;
  offsetHours: number;
}

export function seedDatabase(
  db: Database.Database,
  reindexFn: (db: Database.Database, entityId: string) => void
) {
  const baseTime = Date.now();
  const iso = (offsetHours: number) =>
    new Date(baseTime - offsetHours * 3600 * 1000).toISOString();

  const items: SeedEntity[] = [
    // Stakeholders
    {
      id: "stk-sarah",
      type: "stakeholder",
      title: "Sarah Chen",
      status: "active",
      horizon: "",
      quarter: "",
      meta: {
        role: "VP of Product",
        team: "Product Leadership",
        teamsLink: "sarah@acme.internal",
      },
      body: `Executive sponsor for [[Self-Serve Onboarding v2]] and [[Enterprise SSO & Audit Logs]].\n\n### Working Style\n- Prefers concise 1-page decision memos with clear trade-offs.\n- Strongly focused on activation rate and enterprise readiness. #leadership #exec`,
      offsetHours: 120,
    },
    {
      id: "stk-marcus",
      type: "stakeholder",
      title: "Marcus Rivera",
      status: "active",
      horizon: "",
      quarter: "",
      meta: {
        role: "Staff Backend Engineer",
        team: "Platform",
        teamsLink: "marcus@acme.internal",
      },
      body: `Tech lead on [[Billing Usage Metering]] and [[Enterprise SSO & Audit Logs]].\n\n### Notes\n- Flagged Stripe webhook idempotency risks early.\n- Great partner for architecture trade-offs. #engineering #platform`,
      offsetHours: 110,
    },
    {
      id: "stk-priya",
      type: "stakeholder",
      title: "Priya Nair",
      status: "active",
      horizon: "",
      quarter: "",
      meta: {
        role: "Product Design Lead",
        team: "Design",
        teamsLink: "priya@acme.internal",
      },
      body: `Leading UX for [[Self-Serve Onboarding v2]] and [[AI Context Search]].\n\n- Advocates for progressive disclosure over crowded settings pages. #design #ux`,
      offsetHours: 100,
    },

    // Projects
    {
      id: "proj-onboarding",
      type: "project",
      title: "Self-Serve Onboarding v2",
      status: "in_progress",
      horizon: "now",
      quarter: "Q1 2027",
      meta: {
        owner: "[[Sarah Chen]]",
        summary: "Reduce time-to-first-value from 18m to under 4m with guided workspace templates.",
      },
      body: `## Goal\nIncrease Day-1 activation from 34% to 50%.\n\n## Key Links\n- Design lead: [[Priya Nair]]\n- Sponsor: [[Sarah Chen]]\n- Key decision: [[Use Interactive Checklist Over Video Tour]]\n\n## Open Questions\n- Should we gate workspace templates behind team size? #growth #onboarding`,
      offsetHours: 72,
    },
    {
      id: "proj-sso",
      type: "project",
      title: "Enterprise SSO & Audit Logs",
      status: "planned",
      horizon: "next",
      quarter: "Q2 2027",
      meta: {
        owner: "[[Marcus Rivera]]",
        summary: "SAML 2.0 + SCIM provisioning + immutable admin audit trail for Fortune 500 deals.",
      },
      body: `## Why Now\nBlocked 3 enterprise deals in Q4 due to missing SAML + SCIM.\n\n## Stakeholders\n- [[Sarah Chen]] (sponsor)\n- [[Marcus Rivera]] (tech lead)\n\n## Related Decision\n- [[Adopt WorkOS for SAML & SCIM]]\n\n#enterprise #security`,
      offsetHours: 65,
    },
    {
      id: "proj-metering",
      type: "project",
      title: "Billing Usage Metering",
      status: "in_progress",
      horizon: "now",
      quarter: "Q1 2027",
      meta: {
        owner: "[[Marcus Rivera]]",
        summary: "Real-time event ingestion for seat + API usage billing.",
      },
      body: `## Scope\n- Track workspace API calls and active seats hourly.\n- Sync daily aggregates to billing provider.\n\nTech lead: [[Marcus Rivera]]. #billing #platform`,
      offsetHours: 50,
    },
    {
      id: "proj-ai-search",
      type: "project",
      title: "AI Context Search",
      status: "idea",
      horizon: "later",
      quarter: "Q3 2027",
      meta: {
        owner: "[[Priya Nair]]",
        summary: "Semantic search across workspace docs and comments.",
      },
      body: `Early exploration with [[Priya Nair]] on how users find scattered context. #ai #search`,
      offsetHours: 40,
    },

    // Decisions
    {
      id: "dec-checklist",
      type: "decision",
      title: "Use Interactive Checklist Over Video Tour",
      status: "accepted",
      horizon: "",
      quarter: "",
      meta: {
        date: "2026-12-18",
        projectId: "proj-onboarding",
        stakeholders: ["Sarah Chen", "Priya Nair"],
        context: "Users skip 90-second onboarding videos (72% drop-off in usability tests).",
        decision: "Ship a 3-step interactive checklist with live sample data instead of a modal video tour.",
        rationale: "Interactive checklists let users experience core value in < 3 minutes and are cheaper to maintain when UI changes.",
      },
      body: `Agreed in [[Onboarding Activation Review]] with [[Sarah Chen]] and [[Priya Nair]] for [[Self-Serve Onboarding v2]]. #onboarding #ux`,
      offsetHours: 48,
    },
    {
      id: "dec-workos",
      type: "decision",
      title: "Adopt WorkOS for SAML & SCIM",
      status: "proposed",
      horizon: "",
      quarter: "",
      meta: {
        date: "2026-12-20",
        projectId: "proj-sso",
        stakeholders: ["Marcus Rivera", "Sarah Chen"],
        context: "Building custom SAML + Okta/Azure SCIM connectors in-house would take ~8 weeks of Platform eng.",
        decision: "Use WorkOS for SAML & Directory Sync so we can ship Enterprise SSO in 2 weeks.",
        rationale: "Saves 6 weeks of engineering time and unblocks Acme Corp ($180k ARR) in Q2.",
      },
      body: `Pending final security review by [[Marcus Rivera]] and budget sign-off from [[Sarah Chen]] for [[Enterprise SSO & Audit Logs]]. #enterprise #architecture`,
      offsetHours: 30,
    },

    // Meetings
    {
      id: "mtg-onboarding-review",
      type: "meeting",
      title: "Onboarding Activation Review",
      status: "",
      horizon: "",
      quarter: "",
      meta: {
        date: "2026-12-18",
        duration: "45m",
        projectId: "proj-onboarding",
        attendees: ["Sarah Chen", "Priya Nair"],
        summary:
          "Reviewed funnel drop-off data for [[Self-Serve Onboarding v2]] with [[Sarah Chen]] and [[Priya Nair]].",
        keyOutcomes: [
          "72% of users close the welcome video within 8 seconds.",
          "Sample workspace templates doubled completion in prototype testing.",
        ],
        blockers: [
          "Need final empty-state copy sign-off before engineering sprint starts.",
        ],
        risks: [
          {
            risk: "Template data could look stale for enterprise prospects",
            impact: "Medium — mitigate with industry-neutral sample tasks",
          },
        ],
      },
      body: `### Summary\nReviewed funnel drop-off data for [[Self-Serve Onboarding v2]] with [[Sarah Chen]] and [[Priya Nair]].\n\n### Key Takeaways\n- 72% of users close the welcome video within 8 seconds.\n- Sample workspace templates doubled completion in prototype testing.\n- Decision made: [[Use Interactive Checklist Over Video Tour]].\n\n### Action Items\n- [ ] [[Priya Nair]] to finalize 3-step checklist Figma mocks by Friday\n- [ ] Share activation cohort breakdown with [[Sarah Chen]]\n\n#onboarding #meeting`,
      offsetHours: 46,
    },
    {
      id: "mtg-platform-sync",
      type: "meeting",
      title: "Platform & Enterprise Architecture Sync",
      status: "",
      horizon: "",
      quarter: "",
      meta: {
        date: "2026-12-21",
        duration: "30m",
        projectId: "proj-sso",
        attendees: ["Marcus Rivera", "Sarah Chen"],
        summary:
          "Discussed Q1/Q2 sequencing between [[Billing Usage Metering]] and [[Enterprise SSO & Audit Logs]] with [[Marcus Rivera]].",
        keyOutcomes: [
          "Aligned on WorkOS for SAML/SCIM to hit Q2 enterprise commitments.",
          "Confirmed Q1 metering rollout milestones.",
        ],
        blockers: [
          "Metering webhook queue needs dead-letter retries before launch.",
        ],
        dependencies: [
          {
            dependency: "WorkOS security questionnaire approval",
            affects: "Enterprise SSO beta rollout",
          },
        ],
      },
      body: `### Summary\nDiscussed Q1/Q2 sequencing between [[Billing Usage Metering]] and [[Enterprise SSO & Audit Logs]] with [[Marcus Rivera]].\n\n### Notes\n- Metering webhook queue needs dead-letter retries before launch.\n- Proposed [[Adopt WorkOS for SAML & SCIM]] to avoid delaying Q2 enterprise commitments.\n\n### Action Items\n- [ ] [[Marcus Rivera]] to run WorkOS security questionnaire check\n- [x] Confirm Q1 metering rollout milestones with [[Sarah Chen]]\n\n#platform #enterprise`,
      offsetHours: 20,
    },

    // Quick Captures (Inbox)
    {
      id: "cap-1",
      type: "capture",
      title: "Customer call insight: Acme Corp SSO requirement",
      status: "unprocessed",
      horizon: "",
      quarter: "",
      meta: { source: "quick-capture" },
      body: `Acme Corp CISO mentioned they require Okta SCIM group-to-role mapping, not just SAML login. Need to factor this into [[Enterprise SSO & Audit Logs]] and [[Adopt WorkOS for SAML & SCIM]].\n\n- [ ] Check if WorkOS Directory Sync supports custom role mapping for [[Enterprise SSO & Audit Logs]] #enterprise #customer-feedback`,
      offsetHours: 6,
    },
    {
      id: "cap-2",
      type: "capture",
      title: "Idea: Pre-populate onboarding checklist with team role",
      status: "unprocessed",
      horizon: "",
      quarter: "",
      meta: { source: "quick-capture" },
      body: `If someone selects "Engineering" vs "Product" in step 1 of [[Self-Serve Onboarding v2]], we could tailor the 3 checklist items. Mentioned to [[Priya Nair]] — let's test in v2.1. #onboarding #growth`,
      offsetHours: 2,
    },
  ];

  const insertEntity = db.prepare(
    `INSERT INTO entities (id, type, title, body, status, horizon, quarter, meta, is_sample, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );

  for (const item of items) {
    const ts = iso(item.offsetHours);
    insertEntity.run(
      item.id,
      item.type,
      item.title,
      item.body,
      item.status,
      item.horizon,
      item.quarter,
      JSON.stringify(item.meta),
      ts,
      ts
    );
  }

  // Reindex all seeded entities so links, tags, FTS5, and markdown checkbox tasks are populated
  for (const item of items) {
    reindexFn(db, item.id);
  }
}
