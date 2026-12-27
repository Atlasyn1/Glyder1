import type { RefObject } from 'react';

interface GlyderTreeProps {
  side: 'right' | 'left';
  perchRef: RefObject<HTMLDivElement | null>;
  isPerched?: boolean;
  className?: string;
}

export function GlyderTree({ side, perchRef, isPerched = false, className = '' }: GlyderTreeProps) {
  const isRight = side === 'right';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none relative ${className}`}
    >
      {/* Drifting falling leaves */}
      <span
        className="glyder-leaf absolute w-2.5 h-1.5 rounded-full bg-[#2dd4bf]/70 dark:bg-[#5eead4]/65"
        style={{
          top: '30%',
          left: isRight ? '32%' : '56%',
          animationDelay: '0s',
        }}
      />
      <span
        className="glyder-leaf absolute w-2 h-1 rounded-full bg-[#0f766e]/60 dark:bg-[#2dd4bf]/60"
        style={{
          top: '42%',
          left: isRight ? '48%' : '38%',
          animationDelay: '2.1s',
        }}
      />
      <span
        className="glyder-leaf absolute w-2 h-1.5 rounded-full bg-[#5eead4]/75 dark:bg-[#99f6e4]/55"
        style={{
          top: '24%',
          left: isRight ? '56%' : '28%',
          animationDelay: '4.2s',
        }}
      />

      {/* Perch anchor node (exact launch / landing coordinate for the flying Glyder) */}
      <div
        ref={perchRef}
        className="absolute w-3 h-3 -translate-x-1/2 -translate-y-1/2"
        style={{
          top: isRight ? '44%' : '42%',
          left: isRight ? '18%' : '82%',
        }}
      >
        {isPerched && (
          <span
            className="glyder-landing-ring absolute inset-[-18px] rounded-full border-2 border-[#2dd4bf]/70"
          />
        )}
      </div>

      {/* Layered organic SVG tree */}
      <svg
        viewBox="0 0 260 320"
        fill="none"
        className="w-full h-full overflow-visible drop-shadow-[0_14px_26px_rgba(15,118,110,0.16)] dark:drop-shadow-[0_14px_30px_rgba(15,118,110,0.3)]"
        style={{ transform: isRight ? undefined : 'scaleX(-1)' }}
      >
        {/* Ground shadow */}
        <ellipse cx="152" cy="306" rx="68" ry="9" className="fill-[#0f766e]/12 dark:fill-black/40" />

        {/* Subtle moss tuft */}
        <path
          d="M96 306 C108 293, 128 295, 134 306 Z"
          className="fill-[#14b8a6]/35 dark:fill-[#14b8a6]/25"
        />
        <path
          d="M166 306 C174 295, 194 292, 206 306 Z"
          className="fill-[#0f766e]/35 dark:fill-[#0f766e]/30"
        />

        {/* Trunk & roots */}
        <path
          d="M138 308 C142 268, 144 212, 139 148 L158 148 C156 210, 162 268, 174 308 C164 309, 146 309, 138 308 Z"
          className="fill-[#5c4033] dark:fill-[#443129]"
        />
        {/* Bark highlight */}
        <path
          d="M144 294 C146 254, 148 205, 144 156"
          stroke="rgba(255,237,213,0.22)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Main takeoff / landing branch reaching inward */}
        <path
          d="M141 168 C116 154, 86 144, 44 140"
          stroke="#5c4033"
          className="dark:stroke-[#443129]"
          strokeWidth="9"
          strokeLinecap="round"
        />
        {/* Secondary twig on branch */}
        <path
          d="M92 149 C80 138, 72 132, 62 126"
          stroke="#5c4033"
          className="dark:stroke-[#443129]"
          strokeWidth="4"
          strokeLinecap="round"
        />
        {/* Opposite smaller balance branch */}
        <path
          d="M156 176 C178 164, 198 156, 214 146"
          stroke="#5c4033"
          className="dark:stroke-[#443129]"
          strokeWidth="6"
          strokeLinecap="round"
        />

        {/* Swaying canopy layers */}
        <g className="glyder-canopy-sway" style={{ transformOrigin: '150px 140px' }}>
          {/* Deep back canopy */}
          <ellipse cx="164" cy="112" rx="68" ry="52" className="fill-[#0b4f48] dark:fill-[#0a3c37]" />
          <ellipse cx="116" cy="114" rx="52" ry="40" className="fill-[#0d5e55] dark:fill-[#0d4a44]" />
          <ellipse cx="198" cy="128" rx="44" ry="34" className="fill-[#0d5e55] dark:fill-[#0d4a44]" />

          {/* Mid lush teal layer */}
          <ellipse cx="148" cy="96" rx="62" ry="46" className="fill-[#0f766e] dark:fill-[#0f6d65]" />
          <ellipse cx="190" cy="114" rx="42" ry="30" className="fill-[#0f766e] dark:fill-[#117970]" />
          <ellipse cx="102" cy="108" rx="38" ry="26" className="fill-[#0f766e] dark:fill-[#117970]" />

          {/* Sunlit upper crown highlights */}
          <ellipse cx="136" cy="76" rx="42" ry="28" className="fill-[#14b8a6] dark:fill-[#14b8a6]/85" />
          <ellipse cx="168" cy="84" rx="32" ry="20" className="fill-[#2dd4bf]/80 dark:fill-[#2dd4bf]/70" />
          <ellipse cx="122" cy="66" rx="22" ry="13" className="fill-[#5eead4]/75 dark:fill-[#5eead4]/55" />

          {/* Leaf cluster perched near the branch tip */}
          <ellipse cx="64" cy="124" rx="14" ry="8" className="fill-[#14b8a6] dark:fill-[#2dd4bf]/80" />
          <ellipse cx="76" cy="118" rx="10" ry="6" className="fill-[#5eead4]/85 dark:fill-[#5eead4]/70" />
          <circle cx="48" cy="134" r="3" className="fill-[#99f6e4]/90" />
        </g>

        {/* Tiny luminous blossom/dew dots */}
        <circle cx="114" cy="92" r="2.6" className="fill-[#fef3c7] dark:fill-[#99f6e4]/90" />
        <circle cx="172" cy="102" r="2.2" className="fill-[#fef3c7] dark:fill-[#5eead4]/90" />
        <circle cx="146" cy="62" r="2.4" className="fill-[#ccfbf1]" />
      </svg>
    </div>
  );
}
