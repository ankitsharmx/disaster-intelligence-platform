import React from "react";

/**
 * Bespoke SVG icon set for Government Command & Operational GIS views.
 * Hazard glyphs are drawn on a 24px grid with 1.75 stroke matching Lucide icons.
 */
type P = React.SVGProps<SVGSVGElement> & { size?: number };

const base = (size = 24, p: React.SVGProps<SVGSVGElement>) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  ...p,
});

export function FloodIcon({ size, ...p }: P) {
  return (
    <svg {...base(size, p)}>
      <path d="M5 11.5 12 5l7 6.5" />
      <path d="M7 10v3M17 10v3" />
      <path d="M2.5 16c1.5 0 1.5-1.2 3-1.2s1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2" />
      <path d="M2.5 20c1.5 0 1.5-1.2 3-1.2s1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2" />
    </svg>
  );
}

export function FireIcon({ size, ...p }: P) {
  return (
    <svg {...base(size, p)}>
      <path d="M12 3c.6 3.4 5 5.6 5 10.2A5 5 0 0 1 7 13.2c0-2.1 1-3.4 2.1-4.4.1 1.8.9 2.7 1.9 2.7C11.6 9.4 11 6 12 3Z" />
      <path d="M10 18.2c0-1.3.8-2 2-3 1.2 1 2 1.7 2 3" />
    </svg>
  );
}

export function LandslideIcon({ size, ...p }: P) {
  return (
    <svg {...base(size, p)}>
      <path d="M3 20 9.5 8l3.5 6 2.5-3.5L21 20H3Z" />
      <circle cx="17" cy="5.5" r="1.2" />
      <circle cx="20" cy="8.5" r=".9" />
      <circle cx="14.5" cy="7" r=".8" />
    </svg>
  );
}

export function RoadBlockIcon({ size, ...p }: P) {
  return (
    <svg {...base(size, p)}>
      <path d="M8 21 10 3M16 21 14 3" />
      <rect x="4" y="10.5" width="16" height="4.5" rx="1" />
      <path d="m9 10.5-1.8 4.5M13.5 10.5 11.7 15M18 10.5 16.2 15" />
    </svg>
  );
}

export function StructureDamageIcon({ size, ...p }: P) {
  return (
    <svg {...base(size, p)}>
      <path d="M5 21V8.5L12 4l7 4.5V21M3.5 21h17" />
      <path d="m12.5 8-2.2 4 3 2-2.3 5" />
    </svg>
  );
}

export function HazardIcon({ size, ...p }: P) {
  return (
    <svg {...base(size, p)}>
      <path d="M12 4 21.5 19.5h-19L12 4Z" />
      <path d="M12 10v4.2M12 16.8v.01" />
    </svg>
  );
}

export const INCIDENT_ICONS: Record<string, (p: P) => React.ReactElement> = {
  flood: FloodIcon,
  fire: FireIcon,
  landslide: LandslideIcon,
  blocked_road: RoadBlockIcon,
  infrastructure: StructureDamageIcon,
  other: HazardIcon,
};

/** Brand mark: shield with telemetry pulse trace. */
export function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path
        d="M16 2.5 27 6.5V15c0 7-4.5 12.5-11 14.5C9.5 27.5 5 22 5 15V6.5L16 2.5Z"
        fill="#e8590c"
      />
      <path
        d="M16 2.5 27 6.5V15c0 7-4.5 12.5-11 14.5V2.5Z"
        fill="#000"
        opacity=".16"
      />
      <path
        d="M9 16.2h3.2l2-5.2 3.4 10 2.2-4.8H23"
        stroke="#fff"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ---------- Officer GIS Leaflet Marker HTML ---------- */

const GLYPH: Record<string, string> = {
  hospital: '<path d="M10.5 6h3v4.5H18v3h-4.5V18h-3v-4.5H6v-3h4.5V6Z" fill="#fff"/>',
  shelter: '<path d="M12 6.5 5.5 12H7.5v5.5h9V12h2L12 6.5Z" fill="#fff"/>',
  police: '<path d="M12 6 17.5 8v3.8c0 3-2.3 5-5.5 6.2-3.2-1.2-5.5-3.2-5.5-6.2V8L12 6Z" fill="#fff"/>',
  fire_station:
    '<path d="M12 5.5c.4 2.3 3.6 3.8 3.6 7a3.6 3.6 0 0 1-7.2 0c0-1.5.7-2.4 1.5-3.1.1 1.2.6 1.9 1.4 1.9C11.2 10.2 11.3 7.5 12 5.5Z" fill="#fff"/>',
  default: '<circle cx="12" cy="12" r="3.5" fill="#fff"/>',
};

const FILL: Record<string, string> = {
  hospital: "#c92a4a",
  shelter: "#2b6cb0",
  police: "#0f766e",
  fire_station: "#d9480f",
  default: "#4b5563",
};

/** Round facility badge (28px). */
export function facilityMarkerHtml(category: string): string {
  const key = GLYPH[category] ? category : "default";
  return `<svg width="28" height="28" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="10.5" fill="${FILL[key]}" stroke="#fff" stroke-width="1.5"/>${GLYPH[key]}</svg>`;
}

/** Incident triangle marker (30px) with status-tinted ring. */
export function incidentMarkerHtml(fillColor = "#d97706", pulse = true): string {
  const ring = pulse ? '<span class="ar-incident-ring"></span>' : "";
  return `<div style="position:relative;width:30px;height:30px">${ring}<svg width="30" height="30" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" style="position:relative"><path d="M12 2.8 22 20H2L12 2.8Z" fill="${fillColor}" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 9v5M12 16.8v.01" stroke="#fff" stroke-width="2" stroke-linecap="round" transform="translate(0 .5)"/></svg></div>`;
}
