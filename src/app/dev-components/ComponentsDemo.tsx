"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { Dialog, Sheet } from "@/components/Dialog";
import { MailIcon } from "@/components/icons";
import { TextField } from "@/components/TextField";
import { useToast } from "@/components/Toast";

export function ComponentsDemo() {
  const [dialog, setDialog] = useState(false);
  const [closes, setCloses] = useState(0);
  const [sheet, setSheet] = useState(false);
  const toast = useToast();
  return (
    <main className="mx-auto w-full max-w-md space-y-6 p-6">
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => setDialog(true)}>Open dialog</Button>
        <Button variant="secondary" onClick={() => setSheet(true)}>
          Open sheet
        </Button>
        <Button variant="soft" onClick={() => toast("Link copied")}>
          Show toast
        </Button>
      </div>
      <p data-testid="closes">Dialog closed {closes} times</p>
      <TextField
        label="Email address"
        type="email"
        placeholder="name@example.com"
        help="We only use it to send results."
      />
      <TextField
        label="Email address"
        type="email"
        defaultValue="sam@example"
        error="Enter a full email address."
      />
      <TextField label="Password" type="password" defaultValue="correct horse" />
      <TextField label="Email address" defaultValue="sam@example.com" disabled />

      <Dialog
        open={dialog}
        onClose={() => {
          setDialog(false);
          setCloses((n) => n + 1);
        }}
        title="Share these results"
        description="Anyone with the link can see this meal breakdown."
      >
        <TextField label="Link" defaultValue="rootplate.app/r/7gk2mq" readOnly />
        <div className="flex justify-end">
          <Button variant="secondary" onClick={() => setDialog(false)}>
            Done
          </Button>
        </div>
      </Dialog>

      <Sheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="Email these results"
        description="We'll send the full breakdown for Chicken tagine with couscous."
      >
        <TextField label="Email address" type="email" defaultValue="sam@example.com" />
        <Button variant="soft" className="w-full" onClick={() => toast("Link copied")}>
          Copy link
        </Button>
        <Button icon={<MailIcon />} className="w-full">
          Send email
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => setSheet(false)}>
          Cancel
        </Button>
      </Sheet>
    </main>
  );
}
