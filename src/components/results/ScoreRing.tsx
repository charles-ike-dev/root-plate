export function scoreTone(score: number) {
  if (score >= 7) return { color: "var(--good)", label: "Healthy" };
  if (score >= 4) return { color: "var(--warn)", label: "Moderate" };
  return { color: "var(--bad)", label: "Less healthy" };
}

/** The health score out of 10 as a ring, coloured by how healthy it is. */
export function ScoreRing({ score }: { score: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const tone = scoreTone(score);
  return (
    <div
      className="relative size-24 shrink-0"
      role="img"
      aria-label={`Health score ${score} out of 10: ${tone.label}`}
    >
      <svg viewBox="0 0 80 80" className="size-full -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="8" />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke={tone.color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 10)}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <p className="text-num leading-none tabular-nums">
          {score}
          <span className="text-small font-medium text-muted">/10</span>
        </p>
      </div>
    </div>
  );
}
