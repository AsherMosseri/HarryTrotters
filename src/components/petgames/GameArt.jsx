// Small pictures of each pet game (3.2), for the tiles on the Pets shelf and
// the game picker on the Pet games screen (3.6). 64 × 48, any size.

// Two singers and four lanes of paw notes, in team colors.
export function JamArt({ size = 64 }) {
  return (
    <svg viewBox="0 0 64 48" width={size} height={(size * 3) / 4} aria-hidden="true">
      <rect width="64" height="48" rx="8" fill="#1d2440" />
      <rect x="22" y="0" width="20" height="48" fill="rgba(255,255,255,0.08)" />
      <circle cx="25.5" cy="9" r="3.2" fill="none" stroke="#ffe7a8" strokeWidth="1.2" />
      <circle cx="30.5" cy="9" r="3.2" fill="none" stroke="#ffc7a8" strokeWidth="1.2" />
      <circle cx="35.5" cy="9" r="3.2" fill="none" stroke="#b9dcff" strokeWidth="1.2" />
      <circle cx="40.5" cy="9" r="3.2" fill="none" stroke="#b6f2e1" strokeWidth="1.2" />
      <circle cx="25.5" cy="22" r="3" fill="#ffc23d" />
      <circle cx="35.5" cy="30" r="3" fill="#4aa3ff" />
      <circle cx="30.5" cy="40" r="3" fill="#ff7d3a" />
      <circle cx="40.5" cy="17" r="3" fill="#2fd3a7" />
      <circle cx="11" cy="34" r="7" fill="#b9c2ce" stroke="#5b6475" strokeWidth="1.2" />
      <circle cx="13" cy="32" r="1.2" fill="#2a2730" />
      <circle cx="53" cy="34" r="7" fill="#f6a85c" stroke="#a85a26" strokeWidth="1.2" />
      <circle cx="51" cy="32" r="1.2" fill="#2a2730" />
      <path d="M50 12 v8 a2.2 2.2 0 1 1 -1.4 -2 v-5.4 l5 -1 v6.6 a2.2 2.2 0 1 1 -1.4 -2 v-4.6 z" fill="#f2b82e" />
    </svg>
  );
}
export function HopArt({ size = 64 }) {
  return (
    <svg viewBox="0 0 64 48" width={size} height={(size * 3) / 4} aria-hidden="true">
      <rect width="64" height="48" rx="8" fill="#bfe6ff" />
      <rect x="34" y="0" width="10" height="14" fill="#b9c2ce" />
      <rect x="33.6" y="12" width="10.8" height="3" fill="#ff8a1f" />
      <rect x="34" y="31" width="10" height="11" fill="#b9c2ce" />
      <rect x="33.6" y="31" width="10.8" height="3" fill="#ff8a1f" />
      <rect y="42" width="64" height="6" fill="#9aa4b1" />
      <circle cx="18" cy="22" r="7" fill="#f6a85c" stroke="#a85a26" strokeWidth="1.2" />
      <circle cx="20.5" cy="20.5" r="1.3" fill="#2a2730" />
      <path d="M10 27 q-4 3 -2 6" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.9" />
    </svg>
  );
}
// Two pets facing off on a little field: red alliance and blue.
export function BattleArt({ size = 64 }) {
  return (
    <svg viewBox="0 0 64 48" width={size} height={(size * 3) / 4} aria-hidden="true">
      <rect width="64" height="48" rx="8" fill="#d9dde4" />
      <path d="M0 0 H8 V48 H0 Z" fill="#e0475b" opacity="0.85" />
      <path d="M56 0 H64 V48 H56 Z" fill="#3b82f6" opacity="0.85" />
      <path d="M32 6 V42" stroke="#fff" strokeWidth="1.4" strokeDasharray="3 3" />
      <circle cx="20" cy="27" r="8" fill="#f6a85c" stroke="#a85a26" strokeWidth="1.2" />
      <circle cx="23" cy="25" r="1.3" fill="#2a2730" />
      <circle cx="44" cy="27" r="8" fill="#b9c2ce" stroke="#5b6475" strokeWidth="1.2" />
      <circle cx="41" cy="25" r="1.3" fill="#2a2730" />
      <path d="M29 14 l3 4 l3 -4" stroke="#f59e0b" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
export function RallyArt({ size = 64 }) {
  return (
    <svg viewBox="0 0 64 48" width={size} height={(size * 3) / 4} aria-hidden="true">
      <rect width="64" height="48" rx="8" fill="#bfe6ff" />
      <path d="M0 36 Q16 26 32 34 T64 30 V48 H0 Z" fill="#c7905c" />
      <path d="M0 36 Q16 26 32 34 T64 30" stroke="#57b65a" strokeWidth="2.4" fill="none" />
      <g transform="rotate(-8 30 26)">
        <circle cx="26" cy="22" r="5" fill="#f6a85c" stroke="#a85a26" strokeWidth="1" />
        <path d="M17 26 H42 Q45 27 44 31 H16 Q15 27 17 26 Z" fill="#e0475b" stroke="#9b2335" strokeWidth="1" />
        <circle cx="21" cy="32" r="3.6" fill="#2b2b33" />
        <circle cx="38" cy="32" r="3.6" fill="#2b2b33" />
      </g>
      <path d="M54 12 V30" stroke="#4a5363" strokeWidth="1.4" />
      <path d="M54 12 h7 v5 h-7 z" fill="#fff" stroke="#222" strokeWidth="0.8" />
      <path d="M54 12 h3.5 v2.5 h-3.5 z M57.5 14.5 h3.5 v2.5 h-3.5 z" fill="#222" />
    </svg>
  );
}
// 3.6: a tower of parts with a pet on top, under the gantry claw.
export function StackArt({ size = 64 }) {
  return (
    <svg viewBox="0 0 64 48" width={size} height={(size * 3) / 4} aria-hidden="true">
      <rect width="64" height="48" rx="8" fill="#9fd8ff" />
      <rect y="42" width="64" height="6" fill="#9c6b3f" />
      <rect x="20" y="36" width="24" height="6" rx="1" fill="#c98b4f" />
      <rect x="21" y="30" width="22" height="6" rx="1" fill="#3b74d8" />
      <rect x="23" y="24" width="18" height="6" rx="1" fill="#ff8a1f" />
      <rect x="22" y="18" width="18" height="6" rx="1" fill="#c3cbd6" />
      <circle cx="31" cy="13" r="5" fill="#f6a85c" stroke="#a85a26" strokeWidth="1.1" />
      <circle cx="33" cy="12" r="1.1" fill="#2a2730" />
      <rect x="4" y="3" width="56" height="1.6" fill="#5b6475" />
      <rect x="47" y="3" width="1.4" height="3.6" fill="#5b6475" />
      <rect x="40" y="6.6" width="16" height="5" rx="1" fill="#30343c" />
      <rect x="42" y="8.4" width="12" height="1.4" fill="#f2b82e" />
    </svg>
  );
}
// A pet with a bin catching a gear, a spark falling nearby.
export function CatchArt({ size = 64 }) {
  return (
    <svg viewBox="0 0 64 48" width={size} height={(size * 3) / 4} aria-hidden="true">
      <rect width="64" height="48" rx="8" fill="#e6f0fa" />
      <rect y="40" width="64" height="8" fill="#9aa4b1" />
      <rect y="3" width="64" height="3" fill="#7f8a99" />
      <path d="M22 28 h18 l-1.5 6 h-15 z" fill="#2f6fd6" />
      <circle cx="31" cy="38" r="5.5" fill="#f6a85c" stroke="#a85a26" strokeWidth="1.1" />
      <circle cx="33" cy="37" r="1.1" fill="#2a2730" />
      <g transform="translate(31 18)">
        <circle r="4.2" fill="#f2b82e" />
        <circle r="1.4" fill="#a8741a" />
        <path d="M0 -6 v2.2 M0 6 v-2.2 M-6 0 h2.2 M6 0 h-2.2 M-4.2 -4.2 l1.5 1.5 M4.2 4.2 l-1.5 -1.5 M4.2 -4.2 l-1.5 1.5 M-4.2 4.2 l1.5 -1.5" stroke="#f2b82e" strokeWidth="2" />
      </g>
      <path d="M50 12 l1.6 3.6 3.8 .4 -2.9 2.5 .9 3.8 -3.4 -2 -3.4 2 .9 -3.8 -2.9 -2.5 3.8 -.4 z" fill="#ffd34d" />
      <rect x="9" y="14" width="7" height="4.6" rx="1" fill="#30343c" />
      <rect x="10" y="15.8" width="5" height="1.2" fill="#16a34a" />
    </svg>
  );
}
// A green with a ball, the dotted aim and a flag.
export function PuttArt({ size = 64 }) {
  return (
    <svg viewBox="0 0 64 48" width={size} height={(size * 3) / 4} aria-hidden="true">
      <rect width="64" height="48" rx="8" fill="#c99a68" />
      <rect x="6" y="5" width="52" height="38" rx="3" fill="#45a85e" stroke="#c3cbd6" strokeWidth="2" />
      <rect x="24" y="22" width="16" height="4" rx="1" fill="#d9483c" />
      <circle cx="47" cy="14" r="3" fill="#16181f" />
      <path d="M47 14 L48.5 5" stroke="#e8ecf2" strokeWidth="1" />
      <path d="M48.5 5 l6 1.6 -5.4 2 z" fill="#ff8a1f" />
      <circle cx="16" cy="36" r="2.4" fill="#fff" />
      <path d="M19 33 L25 29 M28 27 L33 24 M36 22 L41 18" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" strokeDasharray="0.1 3" />
    </svg>
  );
}
// 3.8: a pet jumping a crate on a running track, with a drone overhead.
export function RunArt({ size = 64 }) {
  return (
    <svg viewBox="0 0 64 48" width={size} height={(size * 3) / 4} aria-hidden="true">
      <rect width="64" height="48" rx="8" fill="#24204a" />
      <rect y="36" width="64" height="12" fill="#14122b" />
      <rect y="36" width="64" height="2" fill="#ffc23d" />
      <rect x="8" y="41" width="8" height="1.6" fill="rgba(255,255,255,0.2)" />
      <rect x="28" y="41" width="8" height="1.6" fill="rgba(255,255,255,0.2)" />
      <rect x="48" y="41" width="8" height="1.6" fill="rgba(255,255,255,0.2)" />
      <rect x="38" y="27" width="9" height="9" rx="1.5" fill="#e0913a" stroke="#8c4f16" strokeWidth="1.2" />
      <path d="M39.5 28.5 l6 6 M45.5 28.5 l-6 6" stroke="#8c4f16" strokeWidth="1.1" />
      <ellipse cx="50" cy="11" rx="6" ry="3" fill="#3b4a6b" />
      <rect x="43" y="7" width="5" height="1.4" fill="#c9d3e6" />
      <rect x="52" y="7" width="5" height="1.4" fill="#c9d3e6" />
      <circle cx="48" cy="11" r="1.1" fill="#ff7d3a" />
      <circle cx="22" cy="22" r="7" fill="#f6a85c" stroke="#a85a26" strokeWidth="1.2" />
      <circle cx="24.5" cy="20.5" r="1.3" fill="#2a2730" />
      <path d="M12 30 q4 -2 6 1" stroke="#fff" strokeWidth="1.4" fill="none" strokeLinecap="round" opacity="0.7" />
    </svg>
  );
}
// Round targets with a ring closing on the next one, and a slide.
export function PadsArt({ size = 64 }) {
  return (
    <svg viewBox="0 0 64 48" width={size} height={(size * 3) / 4} aria-hidden="true">
      <rect width="64" height="48" rx="8" fill="#16324a" />
      <path d="M14 34 L30 16" stroke="rgba(255,255,255,0.25)" strokeWidth="1.2" strokeDasharray="2 3" />
      <path d="M38 30 L52 30" stroke="#4aa3ff" strokeWidth="7" strokeLinecap="round" opacity="0.55" />
      <circle cx="52" cy="30" r="2" fill="#fff" />
      <circle cx="38" cy="30" r="5" fill="#4aa3ff" stroke="#fff" strokeWidth="1.3" />
      <circle cx="14" cy="34" r="5" fill="#ffc23d" stroke="#fff" strokeWidth="1.3" />
      <circle cx="30" cy="16" r="5" fill="#ff7d3a" stroke="#fff" strokeWidth="1.3" />
      <circle cx="30" cy="16" r="9.5" fill="none" stroke="#ffd2b8" strokeWidth="1.3" />
    </svg>
  );
}
// Two drums with notes coming down to them.
export function DrumsArt({ size = 64 }) {
  return (
    <svg viewBox="0 0 64 48" width={size} height={(size * 3) / 4} aria-hidden="true">
      <rect width="64" height="48" rx="8" fill="#2a1d3a" />
      <rect x="12" y="0" width="18" height="40" rx="4" fill="rgba(255,255,255,0.07)" />
      <rect x="34" y="0" width="18" height="40" rx="4" fill="rgba(255,255,255,0.07)" />
      <circle cx="21" cy="10" r="4" fill="#ff7d3a" stroke="#fff" strokeWidth="1.1" />
      <circle cx="43" cy="20" r="4" fill="#4aa3ff" stroke="#fff" strokeWidth="1.1" />
      <ellipse cx="21" cy="36" rx="8" ry="3.4" fill="#ff7d3a" stroke="#fff" strokeWidth="1.2" />
      <rect x="13.5" y="37.5" width="15" height="5" fill="#5a2a14" />
      <ellipse cx="43" cy="36" rx="8" ry="3.4" fill="#4aa3ff" stroke="#fff" strokeWidth="1.2" />
      <rect x="35.5" y="37.5" width="15" height="5" fill="#143a6a" />
    </svg>
  );
}
// 3.11: Pet Defense: a belt path past a blaster on its pad, with junk on the way to the lab door.
export function DefenseArt({ size = 64 }) {
  return (
    <svg viewBox="0 0 64 48" width={size} height={(size * 3) / 4} aria-hidden="true">
      <rect width="64" height="48" rx="8" fill="#dfe4ea" />
      <path d="M-2 12 H40 V36 H66" fill="none" stroke="#f2b82e" strokeWidth="11" />
      <path d="M-2 12 H40 V36 H66" fill="none" stroke="#5d6573" strokeWidth="9" />
      <rect x="51" y="30" width="11" height="12" rx="2" fill="#3b74d8" />
      <rect x="14" y="21" width="13" height="13" rx="3" fill="#3b74d8" />
      <rect x="19" y="15" width="3" height="10" rx="1" fill="#1f3f7a" />
      <circle cx="20.5" cy="27.5" r="3.4" fill="#dbe7ff" stroke="#1f3f7a" strokeWidth="1.2" />
      <path d="M22 18 L30 12.5" stroke="#7fb2ff" strokeWidth="1.4" />
      <ellipse cx="31" cy="12" rx="3.6" ry="2.7" fill="#3f8f4a" />
      <path d="M10 9.5 l2.5 0 1.2 2.1 -1.2 2.1 -2.5 0 -1.2 -2.1 z" fill="#9aa4b1" />
      <circle cx="40" cy="26" r="3" fill="#2b2b33" />
      <rect x="44" y="18" width="10" height="9" rx="2" fill="#2f9e5a" />
      <circle cx="49" cy="22.5" r="2.6" fill="#1d5e37" />
    </svg>
  );
}
