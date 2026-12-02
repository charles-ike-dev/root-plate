import type { Analysis } from "@/lib/schema";
import { Card } from "@/components/ui";
import { HeartIcon, LinkIcon, MinusIcon, PlusIcon, StatusIcon } from "@/components/icons";

/** The health, compatibility and pairings sections of the results. */

export function SectionTitle({
  icon,
  children,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <h3 className="mb-4 flex items-center gap-2 text-h3">
      <span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand">
        {icon}
      </span>
      {children}
    </h3>
  );
}

export function HealthSection({ health }: { health: Analysis["health"] }) {
  return (
    <Card>
      <SectionTitle icon={<HeartIcon className="size-4" />}>Health</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-good-soft/60 p-4">
          <p className="mb-2 text-small font-semibold text-good">The good</p>
          <ul className="space-y-2 text-small">
            {health.pros.map((p, i) => (
              <li key={i} className="flex gap-2">
                <PlusIcon className="mt-0.5 size-4 shrink-0 text-good" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl bg-bad-soft/60 p-4">
          <p className="mb-2 text-small font-semibold text-bad">Watch out for</p>
          <ul className="space-y-2 text-small">
            {health.cons.map((c, i) => (
              <li key={i} className="flex gap-2">
                <MinusIcon className="mt-0.5 size-4 shrink-0 text-bad" />
                {c}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}

const verdict = {
  good: { label: "Good combination", style: "bg-good-soft text-good" },
  mixed: { label: "Mixed combination", style: "bg-warn-soft text-warn" },
  poor: { label: "Poor combination", style: "bg-bad-soft text-bad" },
};

export function CompatibilitySection({
  compatibility,
}: {
  compatibility: Analysis["compatibility"];
}) {
  return (
    <Card>
      <SectionTitle icon={<LinkIcon className="size-4" />}>
        Do the ingredients go well together?
      </SectionTitle>
      <span
        className={`inline-block rounded-full px-3 py-1 text-small font-semibold ${verdict[compatibility.verdict].style}`}
      >
        {verdict[compatibility.verdict].label}
      </span>
      <ul className="mt-4 space-y-2 text-small leading-relaxed">
        {compatibility.notes.map((n, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-line-strong" />
            {n}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function PairingsSection({ pairings }: { pairings: Analysis["pairings"] }) {
  return (
    <Card>
      <SectionTitle icon={<PlusIcon className="size-4" />}>Pairings</SectionTitle>
      <div className="grid gap-5 sm:grid-cols-2">
        <PairingList title="Goes well with" tone="good" items={pairings.compatible} />
        <PairingList title="Better not combined with" tone="bad" items={pairings.incompatible} />
      </div>
    </Card>
  );
}

function PairingList({
  title,
  tone,
  items,
}: {
  title: string;
  tone: "good" | "bad";
  items: { item: string; reason: string }[];
}) {
  return (
    <div>
      <p className={`mb-3 text-small font-semibold ${tone === "good" ? "text-good" : "text-bad"}`}>
        {title}
      </p>
      <ul className="space-y-3 text-small">
        {items.map((p, i) => (
          <li key={i} className="flex gap-3">
            {/* Decorative: the list heading already says whether these go well. */}
            <StatusIcon kind={tone === "good" ? "check" : "x"} tone={tone} />
            <span className="leading-relaxed">
              <span className="font-semibold">{p.item}</span>
              <span className="text-muted"> — {p.reason}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
