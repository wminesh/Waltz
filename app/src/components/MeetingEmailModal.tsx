"use client";

import React, { useState } from "react";
import {
  buildMeetingUpdateBrief,
  resolveMeetingAttendeeEmails,
} from "@/lib/meeting-email";
import { EmailComposeModal } from "./EmailComposeModal";
import type { Entity, TaskItem } from "@/lib/types";

interface MeetingEmailModalProps {
  meeting: Entity;
  tasks: TaskItem[];
  stakeholders: Entity[];
  onClose: () => void;
}

export function MeetingEmailModal({
  meeting,
  tasks,
  stakeholders,
  onClose,
}: MeetingEmailModalProps) {
  const [initialBrief] = useState(() =>
    buildMeetingUpdateBrief({ meeting, tasks })
  );
  const [toRecipients, setToRecipients] = useState<string[]>(() =>
    resolveMeetingAttendeeEmails(meeting.meta.attendees, stakeholders)
  );
  const [ccRecipients, setCcRecipients] = useState<string[]>([]);
  const [subject, setSubject] = useState(initialBrief.subject);
  const [body, setBody] = useState(initialBrief.body);

  return (
    <EmailComposeModal
      modalTitle="Email Meeting Update"
      bodyLabel="Update Brief (Key Outcomes, Action Items, Dependencies)"
      copyLabel="Copy Brief"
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
    />
  );
}
