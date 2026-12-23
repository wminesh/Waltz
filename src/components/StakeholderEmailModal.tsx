"use client";

import React, { useEffect, useState } from "react";
import { buildStakeholderContextualEmail } from "@/lib/stakeholder-prep";
import { EmailComposeModal } from "./EmailComposeModal";
import type { Entity, StakeholderPrepBrief } from "@/lib/types";

interface StakeholderEmailModalProps {
  stakeholderId: string;
  initialBrief?: StakeholderPrepBrief | null;
  stakeholders?: Entity[];
  onClose: () => void;
}

export function StakeholderEmailModal({
  stakeholderId,
  initialBrief = null,
  stakeholders: externalStakeholders,
  onClose,
}: StakeholderEmailModalProps) {
  const [initialDraft] = useState(() =>
    initialBrief ? buildStakeholderContextualEmail(initialBrief) : null
  );

  const [loading, setLoading] = useState(!initialBrief);
  const [error, setError] = useState("");
  const [fetchedStakeholders, setFetchedStakeholders] = useState<Entity[]>([]);
  const [toRecipients, setToRecipients] = useState<string[]>(
    initialDraft?.to || []
  );
  const [ccRecipients, setCcRecipients] = useState<string[]>([]);
  const [subject, setSubject] = useState(initialDraft?.subject || "");
  const [body, setBody] = useState(initialDraft?.body || "");

  const stakeholders = externalStakeholders ?? fetchedStakeholders;

  useEffect(() => {
    if (externalStakeholders) return;
    const controller = new AbortController();
    fetch("/api/entities?type=stakeholder", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!controller.signal.aborted && d?.entities) {
          setFetchedStakeholders(d.entities);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [externalStakeholders]);

  useEffect(() => {
    if (initialBrief) return;
    const controller = new AbortController();
    fetch(`/api/stakeholders/${encodeURIComponent(stakeholderId)}/prep`, {
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) {
          throw new Error("Could not load stakeholder context.");
        }
        return r.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        const brief = data?.brief as StakeholderPrepBrief | undefined;
        if (!brief) {
          setError("Stakeholder not found.");
          setLoading(false);
          return;
        }
        const draft = buildStakeholderContextualEmail(brief);
        setToRecipients(draft.to);
        setSubject(draft.subject);
        setBody(draft.body);
        setLoading(false);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Failed to load.");
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [stakeholderId, initialBrief]);

  return (
    <EmailComposeModal
      modalTitle="Contextual Email to Stakeholder"
      bodyLabel="Email Body (Open Tasks, Pending Decisions, Blockers & Risks)"
      copyLabel="Copy Email"
      stakeholders={stakeholders}
      to={toRecipients}
      cc={ccRecipients}
      subject={subject}
      body={body}
      onChangeTo={setToRecipients}
      onChangeCc={setCcRecipients}
      onChangeSubject={setSubject}
      onChangeBody={setBody}
      onClose={onClose}
      loading={loading}
      loadingLabel="Compiling stakeholder context..."
      error={error}
    />
  );
}
