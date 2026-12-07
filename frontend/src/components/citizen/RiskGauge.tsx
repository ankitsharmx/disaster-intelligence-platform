"use client";

import React from "react";

interface RiskGaugeProps {
  score: number | null; // 0..100, null = no data
  level: string; // LOW | MODERATE | MEDIUM | HIGH | CRITICAL
  width?: number;
  height?: number;
}

export default function RiskGauge({
  score,
  level,
  width = 136,
  height = 82,
}: RiskGaugeProps) {
  const known = score !== null && Number.isFinite(score);
  const clamped = known ? Math.max(0, Math.min(100, score as number)) : 0;
  // -78deg (Low left) -> 0deg (Moderate top) -> +78deg (Critical right)
  const angleDeg = -78 + (clamped / 100) * 156;

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 120 74"
      role="img"
      aria-label={known ? `Risk level ${level} (${clamped}/100)` : "Risk level not available"}
      className="shrink-0"
    >
      <g fill="none" strokeWidth="12" strokeLinecap="butt" opacity={known ? 1 : 0.35}>
        <path d="M12 62A48 48 0 0 1 36 20.4" stroke="#17703D" />
        <path d="M36 20.4A48 48 0 0 1 84 20.4" stroke="#F2A20C" />
        <path d="M84 20.4A48 48 0 0 1 108 62" stroke="#C81E2E" />
      </g>
      {known && (
        <g transform={`rotate(${angleDeg} 60 62)`}>
          <path d="M60 62L60 22" stroke="#0F1F3D" strokeWidth="4" strokeLinecap="round" />
        </g>
      )}
      <circle cx="60" cy="62" r="6" fill="#0F1F3D" />
    </svg>
  );
}
