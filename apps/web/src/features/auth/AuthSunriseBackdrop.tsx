import { useId } from 'react';
import { cn } from '@/lib/utils';

interface AuthSunriseBackdropProps {
  className?: string;
}

const STARS = [
  [180, 92, 1.4],
  [312, 140, 1.1],
  [455, 70, 1.5],
  [590, 126, 1.1],
  [704, 58, 1.3],
  [760, 168, 1],
  [1110, 90, 1.4],
  [1250, 58, 1.1],
  [1368, 152, 1.2],
  [1480, 92, 1.5],
  [1030, 150, 1],
  [86, 228, 1.2],
] as const;

const CLOUDS: ReadonlyArray<{
  x: number;
  y: number;
  scale: number;
  tone: 'rose' | 'violet' | 'warm';
}> = [
  { x: 120, y: 168, scale: 1.2, tone: 'violet' },
  { x: 470, y: 214, scale: 0.9, tone: 'rose' },
  { x: 760, y: 138, scale: 1.1, tone: 'violet' },
  { x: 1120, y: 202, scale: 1.25, tone: 'rose' },
  { x: 1420, y: 128, scale: 1.05, tone: 'violet' },
  { x: 280, y: 390, scale: 0.85, tone: 'warm' },
  { x: 690, y: 360, scale: 0.7, tone: 'warm' },
  { x: 1240, y: 382, scale: 0.95, tone: 'warm' },
];

const LEAVES = [
  { x: 58, y: 44, rx: 34, ry: 13, rotate: -28, fill: 'leafA' },
  { x: 104, y: 62, rx: 32, ry: 12, rotate: 18, fill: 'leafB' },
  { x: 160, y: 70, rx: 36, ry: 13, rotate: -14, fill: 'leafA' },
  { x: 210, y: 88, rx: 30, ry: 11, rotate: 26, fill: 'leafC' },
  { x: 256, y: 100, rx: 28, ry: 10, rotate: -8, fill: 'leafB' },
  { x: 48, y: 92, rx: 28, ry: 11, rotate: 42, fill: 'leafB' },
  { x: 132, y: 118, rx: 26, ry: 10, rotate: 38, fill: 'leafC' },
  { x: 700, y: 32, rx: 28, ry: 10, rotate: -20, fill: 'leafA' },
  { x: 748, y: 50, rx: 24, ry: 9, rotate: 22, fill: 'leafB' },
  { x: 804, y: 34, rx: 26, ry: 9, rotate: -12, fill: 'leafC' },
] as const;

/** Stylised wildflowers placed along the foreground grasses. */
const FLOWERS = [
  { x: 74, y: 878, r: 5, stem: 20, tone: '#ffe6a6' },
  { x: 118, y: 920, r: 4, stem: 18, tone: '#fff7ef' },
  { x: 182, y: 892, r: 5.5, stem: 22, tone: '#ffd7e2' },
  { x: 236, y: 944, r: 4, stem: 16, tone: '#ffe6a6' },
  { x: 318, y: 912, r: 4, stem: 18, tone: '#fff7ef' },
  { x: 980, y: 894, r: 4.5, stem: 18, tone: '#ffe6a6' },
  { x: 1032, y: 922, r: 4, stem: 16, tone: '#ffd7e2' },
  { x: 1094, y: 886, r: 5, stem: 20, tone: '#fff7ef' },
  { x: 1148, y: 930, r: 4, stem: 16, tone: '#ffe6a6' },
] as const;

/**
 * Full-bleed sunrise valley illustration for the auth screens, inspired by
 * the reference login composition but written for FinMate's single-person
 * finance story: one person on a hillside watching the sunrise over a calm
 * river and town. Vector-only, no external assets.
 */
export function AuthSunriseBackdrop({ className }: AuthSunriseBackdropProps) {
  const uid = useId().replace(/:/g, '');
  const id = (name: string) => `${name}-${uid}`;
  const url = (name: string) => `url(#${id(name)})`;

  return (
    <svg
      viewBox="0 0 1600 1000"
      preserveAspectRatio="xMidYMid slice"
      className={cn('pointer-events-none select-none', className)}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={id('sky')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4c52a4" />
          <stop offset="20%" stopColor="#7672c2" />
          <stop offset="41%" stopColor="#c985bd" />
          <stop offset="57%" stopColor="#f29a9f" />
          <stop offset="72%" stopColor="#ffc18d" />
          <stop offset="87%" stopColor="#ffe2a3" />
          <stop offset="100%" stopColor="#ffd79b" />
        </linearGradient>
        <linearGradient id={id('skyTop')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#333987" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#333987" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id('horizonWarm')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe7b5" stopOpacity="0" />
          <stop offset="58%" stopColor="#ffe0a4" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#ffb384" stopOpacity="0.25" />
        </linearGradient>
        <radialGradient id={id('sunGlow')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fffbe4" stopOpacity="0.98" />
          <stop offset="24%" stopColor="#ffe7a9" stopOpacity="0.74" />
          <stop offset="54%" stopColor="#ffb28a" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#ff9b8a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id('sunDisc')} cx="50%" cy="42%" r="60%">
          <stop offset="0%" stopColor="#fffef5" />
          <stop offset="58%" stopColor="#fff3bf" />
          <stop offset="100%" stopColor="#ffd27d" />
        </radialGradient>
        <linearGradient id={id('cloudRose')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff1ef" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#e8abc9" stopOpacity="0.12" />
        </linearGradient>
        <linearGradient id={id('cloudViolet')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e0d2fb" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#8d8bd8" stopOpacity="0.06" />
        </linearGradient>
        <linearGradient id={id('cloudWarm')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe7d2" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#f29c98" stopOpacity="0.06" />
        </linearGradient>
        <linearGradient id={id('mountainFar')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8b79bd" />
          <stop offset="100%" stopColor="#d59bb7" />
        </linearGradient>
        <linearGradient id={id('mountainMid')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#5b5396" />
          <stop offset="100%" stopColor="#8b6da4" />
        </linearGradient>
        <linearGradient id={id('mountainNear')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3d3d78" />
          <stop offset="100%" stopColor="#4c487f" />
        </linearGradient>
        <linearGradient id={id('city')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#35336c" />
          <stop offset="100%" stopColor="#5e528e" />
        </linearGradient>
        <linearGradient id={id('river')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffdda6" />
          <stop offset="20%" stopColor="#f7a99d" />
          <stop offset="55%" stopColor="#9f80bd" />
          <stop offset="100%" stopColor="#435799" />
        </linearGradient>
        <linearGradient id={id('riverGlow')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff4c8" stopOpacity="0.9" />
          <stop offset="48%" stopColor="#ffd895" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#ffd895" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id('bankMid')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#45587a" />
          <stop offset="100%" stopColor="#253858" />
        </linearGradient>
        <linearGradient id={id('hill')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#326263" />
          <stop offset="48%" stopColor="#21484e" />
          <stop offset="100%" stopColor="#112b35" />
        </linearGradient>
        <linearGradient id={id('rock')} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#575e85" />
          <stop offset="100%" stopColor="#252b4a" />
        </linearGradient>
        <linearGradient id={id('hoodie')} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0%" stopColor="#f7eee2" />
          <stop offset="60%" stopColor="#e7dbcd" />
          <stop offset="100%" stopColor="#cbbdad" />
        </linearGradient>
        <linearGradient id={id('trousers')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#334174" />
          <stop offset="100%" stopColor="#1d274c" />
        </linearGradient>
        <linearGradient id={id('hair')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2a233b" />
          <stop offset="100%" stopColor="#4b3e65" />
        </linearGradient>
        <linearGradient id={id('coin')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff4c2" />
          <stop offset="100%" stopColor="#f4b84c" />
        </linearGradient>
        <linearGradient id={id('leafA')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4b876a" />
          <stop offset="100%" stopColor="#23534f" />
        </linearGradient>
        <linearGradient id={id('leafB')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3a755f" />
          <stop offset="100%" stopColor="#1b4547" />
        </linearGradient>
        <linearGradient id={id('leafC')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6b9c72" />
          <stop offset="100%" stopColor="#31675a" />
        </linearGradient>
      </defs>

      {/* Sky */}
      <rect width="1600" height="1000" fill={url('sky')} />
      <rect width="1600" height="520" fill={url('skyTop')} />
      <rect y="430" width="1600" height="330" fill={url('horizonWarm')} />

      {/* Early stars */}
      <g fill="#fff8e8">
        {STARS.map(([cx, cy, r], index) => (
          <circle key={index} cx={cx} cy={cy} r={r} opacity={0.42 - (index % 3) * 0.08} />
        ))}
      </g>

      {/* Sun glow behind clouds and mountains */}
      <circle cx="920" cy="508" r="360" fill={url('sunGlow')} />

      {/* Layered painted clouds */}
      <g>
        {CLOUDS.map((cloud, index) => {
          const fill =
            cloud.tone === 'rose'
              ? url('cloudRose')
              : cloud.tone === 'violet'
                ? url('cloudViolet')
                : url('cloudWarm');
          return (
            <g key={index} transform={`translate(${cloud.x} ${cloud.y}) scale(${cloud.scale})`}>
              <ellipse cx="0" cy="10" rx="156" ry="24" fill={fill} />
              <ellipse cx="-48" cy="-10" rx="86" ry="26" fill={fill} />
              <ellipse cx="36" cy="-20" rx="102" ry="30" fill={fill} />
              <ellipse cx="94" cy="-2" rx="82" ry="21" fill={fill} />
              <ellipse cx="-96" cy="6" rx="68" ry="16" fill={fill} opacity="0.7" />
            </g>
          );
        })}
      </g>

      {/* Sun */}
      <circle cx="920" cy="508" r="82" fill="#ffe8ac" opacity="0.2" />
      <circle cx="920" cy="508" r="56" fill={url('sunDisc')} />

      {/* Distant birds */}
      <g fill="none" stroke="#4d4a83" strokeWidth="2.6" strokeLinecap="round" opacity="0.6">
        <path d="M756 382 q10 -10 20 0 q10 -10 20 0" />
        <path d="M804 356 q7 -7 14 0 q7 -7 14 0" />
        <path d="M1132 318 q9 -9 18 0 q9 -9 18 0" />
        <path d="M1182 346 q6 -6 12 0 q6 -6 12 0" />
        <path d="M1336 286 q7 -7 14 0 q7 -7 14 0" />
      </g>

      {/* Far mountain range */}
      <path
        d="M0 640 L0 556 C96 524 176 478 258 492 C336 506 398 574 486 574 C566 574 630 512 714 510 C790 508 838 570 910 586 C982 602 1050 534 1140 518 C1234 502 1310 558 1414 546 C1498 536 1560 574 1600 596 L1600 720 L0 720 Z"
        fill={url('mountainFar')}
        opacity="0.84"
      />
      <path
        d="M0 668 C112 622 196 594 278 612 C360 630 424 684 512 680 C590 676 636 626 706 610 C776 594 830 632 900 646 C980 662 1054 604 1148 590 C1244 576 1336 626 1432 618 C1512 612 1570 640 1600 654 L1600 760 L0 760 Z"
        fill={url('mountainMid')}
        opacity="0.9"
      />

      {/* Distant town skyline along the horizon */}
      <g fill={url('city')}>
        <rect x="792" y="614" width="22" height="46" rx="2" />
        <rect x="820" y="596" width="30" height="64" rx="2" />
        <rect x="854" y="608" width="20" height="52" rx="2" />
        <rect x="880" y="584" width="32" height="76" rx="3" />
        <rect x="916" y="602" width="24" height="58" rx="2" />
        <rect x="944" y="580" width="30" height="80" rx="3" />
        <rect x="980" y="566" width="38" height="94" rx="3" />
        <rect x="1018" y="596" width="24" height="64" rx="2" />
        <rect x="1046" y="578" width="32" height="82" rx="2" />
        <rect x="1084" y="554" width="34" height="106" rx="3" />
        <rect x="1099" y="530" width="5" height="26" />
        <rect x="1124" y="598" width="26" height="62" rx="2" />
        <rect x="1156" y="574" width="30" height="86" rx="3" />
        <rect x="1188" y="606" width="22" height="54" rx="2" />
      </g>

      {/* Warm windows on the skyline */}
      <g fill="#ffd78b" opacity="0.78">
        <rect x="826" y="604" width="4" height="5" />
        <rect x="834" y="604" width="4" height="5" />
        <rect x="840" y="616" width="4" height="5" />
        <rect x="886" y="594" width="4" height="5" />
        <rect x="895" y="594" width="4" height="5" />
        <rect x="902" y="608" width="4" height="5" />
        <rect x="888" y="622" width="4" height="5" />
        <rect x="950" y="590" width="4" height="5" />
        <rect x="958" y="590" width="4" height="5" />
        <rect x="952" y="606" width="4" height="5" />
        <rect x="960" y="620" width="4" height="5" />
        <rect x="988" y="576" width="5" height="6" />
        <rect x="998" y="576" width="5" height="6" />
        <rect x="1007" y="590" width="5" height="6" />
        <rect x="990" y="604" width="5" height="6" />
        <rect x="1006" y="618" width="5" height="6" />
        <rect x="1052" y="588" width="4" height="5" />
        <rect x="1062" y="588" width="4" height="5" />
        <rect x="1054" y="604" width="4" height="5" />
        <rect x="1090" y="566" width="5" height="6" />
        <rect x="1100" y="566" width="5" height="6" />
        <rect x="1108" y="582" width="5" height="6" />
        <rect x="1092" y="598" width="5" height="6" />
        <rect x="1102" y="614" width="5" height="6" />
        <rect x="1164" y="586" width="4" height="5" />
        <rect x="1174" y="586" width="4" height="5" />
        <rect x="1166" y="602" width="4" height="5" />
      </g>

      {/* Near mountain shoulders framing the river valley */}
      <path
        d="M0 760 L0 680 C90 660 200 668 286 700 C370 732 420 754 506 744 C590 734 634 710 690 722 C724 730 752 752 770 774 L770 900 L0 900 Z"
        fill={url('mountainNear')}
        opacity="0.96"
      />
      <path
        d="M1040 760 C1110 690 1190 654 1286 652 C1390 650 1502 690 1600 742 L1600 900 L1010 900 Z"
        fill={url('mountainNear')}
        opacity="0.94"
      />

      {/* Calm river winding toward the viewer */}
      <path
        d="M884 654 C902 684 880 712 826 742 C760 778 704 840 640 1000 L1108 1000 C1040 866 1004 782 980 722 C962 678 948 662 940 654 Z"
        fill={url('river')}
      />
      <path
        d="M892 654 C906 684 886 714 832 746 C774 782 722 846 672 1000 L890 1000 C874 850 908 728 932 654 Z"
        fill={url('riverGlow')}
        opacity="0.8"
      />

      {/* Sun reflection and ripples */}
      <g>
        <ellipse cx="916" cy="678" rx="22" ry="5" fill="#fff2c2" opacity="0.9" />
        <ellipse cx="908" cy="700" rx="28" ry="5" fill="#ffe6a8" opacity="0.76" />
        <ellipse cx="900" cy="726" rx="36" ry="6" fill="#ffe0a1" opacity="0.66" />
        <ellipse cx="888" cy="758" rx="42" ry="7" fill="#ffdb9b" opacity="0.55" />
        <ellipse cx="872" cy="798" rx="46" ry="7" fill="#ffd596" opacity="0.42" />
        <ellipse cx="852" cy="848" rx="48" ry="8" fill="#ffd09a" opacity="0.3" />
        <g fill="none" stroke="#ffefc7" strokeWidth="2.4" strokeLinecap="round" opacity="0.55">
          <path d="M842 692 h34" />
          <path d="M812 716 h56" />
          <path d="M780 744 h64" />
          <path d="M742 780 h66" />
          <path d="M710 822 h58" />
        </g>
        <g fill="none" stroke="#515c9f" strokeWidth="2" strokeLinecap="round" opacity="0.35">
          <path d="M940 738 h54" />
          <path d="M956 786 h52" />
          <path d="M968 842 h62" />
          <path d="M990 906 h68" />
        </g>
      </g>

      {/* Midground banks with trees and rooftops */}
      <path
        d="M0 826 C138 786 300 792 450 826 C560 850 646 862 724 884 L724 1000 L0 1000 Z"
        fill={url('bankMid')}
      />
      <g fill="#253a59">
        <path d="M470 760 l20 -40 l20 40 Z" />
        <rect x="482" y="758" width="16" height="22" />
        <path d="M522 772 l17 -32 l17 32 Z" />
        <rect x="532" y="770" width="14" height="18" />
        <path d="M574 782 l15 -27 l15 27 Z" />
        <rect x="583" y="780" width="12" height="16" />
        <circle cx="430" cy="770" r="20" fill="#28475a" />
        <circle cx="398" cy="780" r="15" fill="#2d5060" />
        <circle cx="620" cy="776" r="15" fill="#28475a" />
      </g>
      <g fill="#ffd68c" opacity="0.8">
        <rect x="487" y="764" width="4" height="4" />
        <rect x="537" y="776" width="3.5" height="3.5" />
        <rect x="588" y="786" width="3.5" height="3.5" />
      </g>

      {/* Soft floating coin light motes — a quiet personal-finance cue */}
      <g>
        <circle cx="792" cy="438" r="14" fill={url('coin')} opacity="0.86" />
        <circle
          cx="792"
          cy="438"
          r="7"
          fill="none"
          stroke="#fff5d6"
          strokeWidth="2"
          opacity="0.9"
        />
        <circle cx="834" cy="474" r="8" fill={url('coin')} opacity="0.7" />
        <circle
          cx="834"
          cy="474"
          r="4"
          fill="none"
          stroke="#fff5d6"
          strokeWidth="1.5"
          opacity="0.85"
        />
        <circle cx="752" cy="492" r="6" fill={url('coin')} opacity="0.58" />
        <circle cx="1124" cy="424" r="10" fill={url('coin')} opacity="0.52" />
        <circle cx="1360" cy="470" r="7" fill={url('coin')} opacity="0.42" />
      </g>

      {/* Foreground hillside */}
      <path
        d="M0 786 C150 758 332 780 498 824 C588 848 658 842 724 858 C824 882 930 890 1040 846 C1188 786 1372 748 1600 772 L1600 1000 L0 1000 Z"
        fill={url('hill')}
      />
      <path
        d="M0 786 C150 758 332 780 498 824 C560 840 618 842 680 850"
        fill="none"
        stroke="#6b9d7c"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.35"
      />

      {/* Rock outcrop */}
      <g>
        <path
          d="M536 936 C548 898 586 852 640 832 C706 808 794 814 848 850 C882 874 902 910 910 944 Z"
          fill={url('rock')}
        />
        <path
          d="M640 832 C706 808 794 814 848 850"
          fill="none"
          stroke="#9aa0c8"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.42"
        />
        <path
          d="M590 898 C638 872 700 866 764 878"
          fill="none"
          stroke="#191e3b"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.35"
        />
        <path
          d="M786 892 C808 896 828 908 842 924"
          fill="none"
          stroke="#191e3b"
          strokeWidth="2.5"
          strokeLinecap="round"
          opacity="0.3"
        />
      </g>

      {/* Single person sitting on the rock, seen from behind, watching the sunrise */}
      <g>
        {/* Ground shadow on the rock */}
        <ellipse cx="704" cy="826" rx="112" ry="15" fill="#161b36" opacity="0.45" />

        {/* Backpack resting beside them */}
        <g>
          <rect x="552" y="786" width="42" height="50" rx="12" fill="#4f7df3" />
          <rect x="560" y="794" width="26" height="22" rx="7" fill="#6c93f8" opacity="0.85" />
          <path
            d="M562 786 C566 776 580 776 586 786"
            fill="none"
            stroke="#c6d7ff"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M576 800 v14"
            fill="none"
            stroke="#dce7ff"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.85"
          />
        </g>

        {/* Left leg stretched along the rock */}
        <path
          d="M676 804 C648 810 618 812 594 808 C580 806 574 820 588 828 C622 838 662 834 690 822 Z"
          fill={url('trousers')}
        />
        <path d="M586 812 C576 814 570 822 574 830 C578 836 590 836 598 832 Z" fill="#1a2445" />

        {/* Right leg bent up toward the sunrise */}
        <path
          d="M742 792 C766 786 792 770 812 748 C822 736 838 742 838 756 C836 784 806 814 762 826 Z"
          fill={url('trousers')}
        />
        <path
          d="M820 752 C828 776 826 804 816 824"
          fill="none"
          stroke="#2b3767"
          strokeWidth="24"
          strokeLinecap="round"
        />
        <path d="M806 822 C808 834 816 840 830 838 C840 836 844 828 840 818 Z" fill="#1a2445" />

        {/* Seated hips */}
        <path
          d="M654 812 C656 786 676 766 704 766 C732 766 754 782 760 812 C744 828 670 830 654 812 Z"
          fill={url('trousers')}
        />

        {/* Left arm leaning back on the rock */}
        <path
          d="M658 692 C638 712 622 742 618 772"
          fill="none"
          stroke="#e3d6c7"
          strokeWidth="23"
          strokeLinecap="round"
        />
        <path
          d="M658 692 C642 710 628 734 622 760"
          fill="none"
          stroke="#f2e7da"
          strokeWidth="11"
          strokeLinecap="round"
          opacity="0.75"
        />
        <circle cx="617" cy="778" r="9" fill="#e7b597" />

        {/* Hoodie torso */}
        <path
          d="M650 786 C646 748 656 690 676 662 C686 648 708 646 722 654 C746 668 760 702 764 744 C766 766 762 784 756 802 C734 816 676 814 650 786 Z"
          fill={url('hoodie')}
        />
        <path
          d="M738 676 C752 702 758 732 756 762 C754 782 742 800 724 808"
          fill="none"
          stroke="#c8b9a8"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.55"
        />
        <path
          d="M676 668 C668 696 664 732 666 770"
          fill="none"
          stroke="#fff7ee"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.5"
        />

        {/* Hood bunch and drawstrings */}
        <path
          d="M668 662 C684 678 712 682 732 666 C738 678 728 694 708 698 C688 700 670 688 664 676 Z"
          fill="#e9ddcf"
        />
        <path
          d="M684 686 C680 700 680 712 684 722"
          fill="none"
          stroke="#fbf5ec"
          strokeWidth="2.6"
          strokeLinecap="round"
          opacity="0.85"
        />
        <path
          d="M714 686 C716 700 714 712 710 724"
          fill="none"
          stroke="#fbf5ec"
          strokeWidth="2.6"
          strokeLinecap="round"
          opacity="0.85"
        />

        {/* Right arm resting on the raised knee */}
        <path
          d="M746 676 C768 692 780 716 792 738 C798 748 806 750 814 746"
          fill="none"
          stroke="#d8cbbb"
          strokeWidth="23"
          strokeLinecap="round"
        />
        <path
          d="M748 676 C768 692 780 714 790 734"
          fill="none"
          stroke="#f3e9dd"
          strokeWidth="11"
          strokeLinecap="round"
          opacity="0.8"
        />
        <circle cx="818" cy="744" r="9" fill="#e7b597" />

        {/* Neck and head */}
        <path d="M690 644 h16 v22 h-16 z" fill="#d6a181" />
        <ellipse cx="698" cy="614" rx="29" ry="34" fill={url('hair')} />
        <path
          d="M674 598 C682 580 708 574 722 590"
          fill="none"
          stroke="#5d4f7b"
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.6"
        />
        <path
          d="M684 632 C690 644 706 650 718 642"
          fill="none"
          stroke="#211b31"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.6"
        />
        <circle cx="725" cy="618" r="5.5" fill="#e7b597" />

        {/* Notebook and pen resting on the rock */}
        <g transform="rotate(-7 822 836)">
          <rect x="800" y="824" width="44" height="31" rx="5" fill="#f2cf97" />
          <rect x="800" y="824" width="11" height="31" rx="4" fill="#d9aa6c" />
          <path
            d="M818 833 h18 M818 840 h15"
            fill="none"
            stroke="#b98449"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M852 842 l18 -14"
            fill="none"
            stroke="#f4f0ff"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      </g>

      {/* Grass tufts along the hillside crest */}
      <g fill="none" strokeLinecap="round">
        <g stroke="#4b8874" strokeWidth="3.5" opacity="0.8">
          <path d="M24 842 q8 -26 2 -42 M38 846 q-4 -24 8 -38 M62 840 q10 -22 4 -36" />
          <path d="M276 846 q8 -24 2 -38 M292 850 q-4 -22 8 -34 M314 854 q10 -20 4 -32" />
          <path d="M474 846 q10 -26 2 -42 M492 850 q-4 -24 10 -38 M512 856 q8 -22 2 -36" />
          <path d="M936 882 q8 -26 2 -42 M954 880 q-4 -24 10 -36 M976 876 q10 -22 4 -36" />
          <path d="M1192 812 q10 -24 2 -38 M1210 808 q-4 -22 10 -34 M1232 806 q8 -20 2 -32" />
          <path d="M1482 790 q10 -26 2 -40 M1502 788 q-4 -24 10 -36 M1522 790 q10 -22 4 -34" />
        </g>
        <g stroke="#77ad8a" strokeWidth="2.4" opacity="0.7">
          <path d="M52 856 q6 -20 0 -32 M86 852 q10 -18 4 -30" />
          <path d="M342 864 q6 -20 0 -32 M366 868 q10 -18 4 -28" />
          <path d="M1046 862 q6 -20 0 -32 M1072 854 q10 -18 4 -28" />
          <path d="M1276 802 q6 -18 0 -30 M1304 796 q10 -18 4 -28" />
        </g>
        <g stroke="#173a43" strokeWidth="4" opacity="0.85">
          <path d="M128 878 q10 -28 2 -44 M150 876 q-4 -24 12 -38 M176 872 q8 -22 2 -34" />
          <path d="M396 872 q10 -26 2 -40 M418 872 q-4 -24 10 -36" />
          <path d="M852 902 q10 -26 2 -40 M874 900 q-4 -24 10 -36" />
          <path d="M1014 890 q10 -24 2 -38 M1036 888 q-4 -22 10 -34" />
          <path d="M1342 800 q10 -24 2 -38 M1364 796 q-4 -22 10 -34" />
        </g>
      </g>

      {/* Wildflowers */}
      <g>
        {FLOWERS.map((flower, index) => (
          <g key={index}>
            <path
              d={`M${flower.x} ${flower.y} q-3 ${flower.stem / 2} 0 ${flower.stem}`}
              fill="none"
              stroke="#3d7d67"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx={flower.x} cy={flower.y} r={flower.r} fill={flower.tone} />
            <circle cx={flower.x} cy={flower.y} r={flower.r * 0.36} fill="#f0a94b" />
          </g>
        ))}
      </g>

      {/* Light particles drifting over the grass */}
      <g fill="#ffe9ad">
        <circle cx="212" cy="836" r="3" opacity="0.7" />
        <circle cx="344" cy="820" r="2.2" opacity="0.6" />
        <circle cx="456" cy="852" r="2.6" opacity="0.55" />
        <circle cx="932" cy="836" r="2.8" opacity="0.65" />
        <circle cx="1088" cy="812" r="2.4" opacity="0.55" />
        <circle cx="1248" cy="780" r="3" opacity="0.5" />
      </g>

      {/* Overhanging leafy branches in the top corners */}
      <g>
        <path
          d="M-30 26 C64 42 150 70 234 104 C274 120 302 128 332 132"
          fill="none"
          stroke="#20304b"
          strokeWidth="13"
          strokeLinecap="round"
        />
        <path
          d="M-18 78 C38 76 92 74 148 60"
          fill="none"
          stroke="#263957"
          strokeWidth="8"
          strokeLinecap="round"
        />
        {LEAVES.map((leaf, index) => (
          <ellipse
            key={index}
            cx={leaf.x}
            cy={leaf.y}
            rx={leaf.rx}
            ry={leaf.ry}
            fill={url(leaf.fill)}
            transform={`rotate(${leaf.rotate} ${leaf.x} ${leaf.y})`}
          />
        ))}
        <path
          d="M654 -14 C700 10 748 26 802 38"
          fill="none"
          stroke="#243652"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <path
          d="M1462 -16 C1500 16 1542 38 1594 50"
          fill="none"
          stroke="#223450"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <ellipse
          cx="1512"
          cy="24"
          rx="34"
          ry="12"
          fill={url('leafA')}
          transform="rotate(24 1512 24)"
        />
        <ellipse
          cx="1564"
          cy="52"
          rx="30"
          ry="10"
          fill={url('leafB')}
          transform="rotate(-8 1564 52)"
        />
        <ellipse
          cx="1478"
          cy="60"
          rx="26"
          ry="9"
          fill={url('leafC')}
          transform="rotate(44 1478 60)"
        />
      </g>
    </svg>
  );
}
