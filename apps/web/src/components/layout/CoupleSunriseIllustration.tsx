/**
 * Custom SVG hero illustration for the Dashboard banner (D16 reference):
 * a couple sitting on a mountain summit at sunrise in soft pastel tones.
 * Vector-only so the app ships without external or generated binary assets.
 */
export function CoupleSunriseIllustration({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1200 300"
      preserveAspectRatio="xMaxYMid slice"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="hero-sky" x1="0" y1="0" x2="1" y2="0.9">
          <stop offset="0%" stopColor="#eff1fb" />
          <stop offset="30%" stopColor="#e7e9fb" />
          <stop offset="56%" stopColor="#f4dcec" />
          <stop offset="78%" stopColor="#fbdccf" />
          <stop offset="100%" stopColor="#f8cbc4" />
        </linearGradient>
        <linearGradient id="hero-top-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#cbd6fb" stopOpacity="0.75" />
          <stop offset="55%" stopColor="#cbd6fb" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="hero-sun-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff3d6" stopOpacity="0.95" />
          <stop offset="42%" stopColor="#ffe1b9" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#ffe1b9" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hero-haze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe9dd" stopOpacity="0" />
          <stop offset="55%" stopColor="#ffe6d8" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#f5d9e6" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="hero-cliff" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#4a4f7e" />
          <stop offset="100%" stopColor="#2d3260" />
        </linearGradient>
        <linearGradient id="hero-pine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2a3763" />
          <stop offset="100%" stopColor="#192444" />
        </linearGradient>
      </defs>

      <rect width="1200" height="300" fill="url(#hero-sky)" />
      <rect width="1200" height="300" fill="url(#hero-top-sky)" />

      {/* Soft pastel clouds */}
      <g>
        <ellipse cx="760" cy="66" rx="130" ry="21" fill="#ffffff" opacity="0.34" />
        <ellipse cx="905" cy="48" rx="112" ry="17" fill="#fde8ef" opacity="0.5" />
        <ellipse cx="1070" cy="78" rx="150" ry="24" fill="#f6d3e6" opacity="0.45" />
        <ellipse cx="648" cy="112" rx="92" ry="13" fill="#ffffff" opacity="0.24" />
        <ellipse cx="1010" cy="122" rx="125" ry="15" fill="#ffe9dd" opacity="0.55" />
        <ellipse cx="1160" cy="136" rx="95" ry="14" fill="#fbd0c8" opacity="0.5" />
      </g>

      {/* Rising sun */}
      <circle cx="848" cy="168" r="190" fill="url(#hero-sun-glow)" />
      <circle cx="848" cy="168" r="29" fill="#ffe8c1" opacity="0.95" />

      {/* Distant birds */}
      <g fill="none" stroke="#7f86b0" strokeWidth="2" strokeLinecap="round" opacity="0.55">
        <path d="M676 72 q7 -7 14 0 q7 -7 14 0" />
        <path d="M724 56 q5 -5 10 0 q5 -5 10 0" />
      </g>

      {/* Layered misty ridges */}
      <path
        d="M430 218 C480 200 520 210 560 194 C600 178 640 198 690 186 C740 174 780 194 830 202 C890 212 940 190 1000 192 C1060 194 1110 200 1150 190 C1175 184 1190 186 1200 192 L1200 300 L430 300 Z"
        fill="#b5bde6"
        opacity="0.6"
      />
      <rect x="430" y="196" width="770" height="70" fill="url(#hero-haze)" />
      <path
        d="M520 300 L560 236 C590 216 620 228 660 210 C700 192 736 214 780 224 C830 236 880 218 930 230 C980 242 1040 218 1100 228 C1150 236 1180 230 1200 234 L1200 300 Z"
        fill="#8b98d0"
        opacity="0.7"
      />
      <path
        d="M560 300 C610 272 660 258 720 262 C770 266 810 248 860 250 C900 252 930 244 970 246 L970 300 Z"
        fill="#5f6daa"
        opacity="0.82"
      />

      {/* Summit ledge */}
      <path
        d="M680 300 C730 278 790 268 850 264 C900 260 940 252 975 248 C1000 245 1040 247 1075 247 C1105 247 1130 240 1160 232 C1180 226 1192 226 1200 228 L1200 300 Z"
        fill="url(#hero-cliff)"
      />
      <path
        d="M975 248 C1000 245 1040 247 1075 247 C1105 247 1130 240 1160 232 C1180 226 1192 226 1200 228"
        fill="none"
        stroke="#ffcbae"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.55"
      />
      <path
        d="M712 290 C760 274 810 268 860 266"
        fill="none"
        stroke="#7c86bb"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.35"
      />
      <ellipse cx="1052" cy="249" rx="60" ry="8" fill="#262b52" opacity="0.5" />

      {/* Couple sitting together, seen from behind */}
      <g>
        <path
          d="M1004 249 C1002 228 1008 210 1022 203 C1034 197 1050 202 1056 214 C1060 224 1061 238 1060 249 Z"
          fill="#f1e9dd"
        />
        <path
          d="M1014 204 C1020 215 1036 216 1046 206"
          fill="none"
          stroke="#d8ccbd"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M1044 216 C1058 228 1070 232 1084 228"
          fill="none"
          stroke="#e8dfd2"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <circle cx="1088" cy="227" r="4.6" fill="#e6b79b" />
        <circle cx="1027" cy="187" r="18.5" fill="#2c2739" />
        <path
          d="M1015 178 C1023 170 1037 172 1041 182"
          fill="none"
          stroke="#4a4363"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.8"
        />
        <circle cx="1046" cy="190" r="3" fill="#e6b79b" />

        <path
          d="M1054 249 C1052 232 1060 217 1076 214 C1090 212 1100 223 1102 237 L1100 249 Z"
          fill="#e8cbd8"
        />
        <path
          d="M1074 226 C1068 234 1070 243 1076 249"
          fill="none"
          stroke="#d9b8c8"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M1072 176 C1086 173 1099 182 1100 196 C1101 212 1098 228 1092 242 C1089 248 1078 248 1076 241 C1078 226 1074 214 1066 203 C1060 191 1063 180 1072 176 Z"
          fill="#5f3d35"
        />
        <path
          d="M1088 180 C1097 185 1100 197 1098 212"
          fill="none"
          stroke="#7d5448"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.7"
        />
        <circle cx="1070" cy="191" r="14.5" fill="#5f3d35" />
      </g>

      {/* Foreground pines */}
      <g fill="url(#hero-pine)">
        <path d="M1148 190 L1166 226 L1157 226 L1171 252 L1154 252 L1154 300 L1140 300 L1140 252 L1123 252 L1137 226 L1128 226 Z" />
        <path
          d="M1182 176 L1203 218 L1192 218 L1208 248 L1188 248 L1188 300 L1172 300 L1172 248 L1152 248 L1168 218 L1157 218 Z"
          opacity="0.96"
        />
        <path
          d="M1116 226 L1129 252 L1123 252 L1134 272 L1123 272 L1123 300 L1113 300 L1113 272 L1102 272 L1113 252 L1107 252 Z"
          opacity="0.88"
        />
      </g>
    </svg>
  );
}
