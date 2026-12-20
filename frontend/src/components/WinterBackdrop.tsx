export function WinterBackdrop() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden="true"
    >
      {/* 1. Base North India December dawn atmospheric gradient (pulled from hero-winter-train.jpg) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, #E7F0F9 0%, #DFECF7 38%, #D8E7F5 72%, #E4EFF9 100%)',
        }}
      />

      {/* 2. Heavily diffused chromatic echo of the hero photo — guarantees zero palette disconnect */}
      <img
        src="/hero-winter-train.jpg"
        alt=""
        className="absolute inset-0 h-full w-full scale-110 object-cover opacity-[0.16] blur-3xl saturate-[1.08]"
      />

      {/* 3. Soft glacial light pools & subtle warm train-headlight dawn glow */}
      <div
        className="absolute -left-24 top-[14%] h-[34rem] w-[34rem] rounded-full opacity-75 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(255, 255, 255, 0.85) 0%, rgba(224, 242, 254, 0.45) 48%, transparent 74%)',
        }}
      />
      <div
        className="absolute -right-20 top-[28%] h-[30rem] w-[30rem] rounded-full opacity-70 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(254, 243, 199, 0.55) 0%, rgba(224, 242, 254, 0.35) 50%, transparent 75%)',
        }}
      />
      <div
        className="absolute bottom-[-8rem] left-[22%] h-[28rem] w-[42rem] rounded-full opacity-65 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(186, 230, 253, 0.45) 0%, rgba(241, 247, 253, 0.3) 55%, transparent 78%)',
        }}
      />

      {/* 4. Slowly drifting volumetric Kohra (winter fog) ribbons */}
      <div
        className="animate-kohra-slow absolute -left-[15%] top-[18%] h-72 w-[130%] opacity-60 blur-3xl"
        style={{
          background:
            'radial-gradient(ellipse 55% 65% at 32% 50%, rgba(255,255,255,0.85) 0%, rgba(240,248,255,0.35) 55%, transparent 80%)',
        }}
      />
      <div
        className="animate-kohra-reverse absolute -left-[15%] top-[56%] h-80 w-[130%] opacity-55 blur-3xl"
        style={{
          background:
            'radial-gradient(ellipse 52% 65% at 68% 50%, rgba(255,255,255,0.8) 0%, rgba(224,242,254,0.38) 52%, transparent 78%)',
        }}
      />

      {/* 5. Whisper-soft winter railway horizon silhouette at the bottom edge (echoing hero gantries & misty pines) */}
      <svg
        viewBox="0 0 1440 280"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-x-0 bottom-0 h-56 w-full opacity-[0.22] sm:h-64"
      >
        <defs>
          <linearGradient id="kohraHorizonMist" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#648BB1" stopOpacity="0.0" />
            <stop offset="45%" stopColor="#648BB1" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#4A749C" stopOpacity="0.7" />
          </linearGradient>
          <linearGradient id="kohraGroundFade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#D8E7F5" stopOpacity="0.0" />
            <stop offset="100%" stopColor="#EAF2FA" stopOpacity="0.92" />
          </linearGradient>
        </defs>

        {/* Distant rolling winter fog hills */}
        <path
          d="M0 215 Q220 168 470 198 T960 185 T1440 205 L1440 280 L0 280 Z"
          fill="url(#kohraHorizonMist)"
        />
        <path
          d="M0 238 Q300 205 620 225 T1180 210 T1440 232 L1440 280 L0 280 Z"
          fill="#7CA0C2"
          fillOpacity="0.22"
        />

        {/* Delicate North India winter trees fading in the mist on left & right margins */}
        <g fill="#5B80A4" fillOpacity="0.38">
          <ellipse cx="75" cy="198" rx="34" ry="26" />
          <ellipse cx="115" cy="206" rx="28" ry="20" />
          <ellipse cx="42" cy="212" rx="26" ry="18" />
          <rect x="72" y="210" width="5" height="36" rx="2" />
          <rect x="112" y="214" width="4" height="32" rx="2" />

          <ellipse cx="1325" cy="196" rx="36" ry="28" />
          <ellipse cx="1378" cy="208" rx="30" ry="22" />
          <ellipse cx="1282" cy="212" rx="24" ry="18" />
          <rect x="1323" y="208" width="5" height="38" rx="2" />
          <rect x="1376" y="216" width="4" height="30" rx="2" />
        </g>

        {/* Subtle overhead railway catenary gantries on right horizon — echoing hero image */}
        <g stroke="#4A749C" strokeOpacity="0.36" fill="none" strokeLinecap="round">
          {/* Farther gantry */}
          <path d="M1115 225 L1115 150 M1205 225 L1205 150 M1112 155 L1208 155 M1115 164 L1205 164" strokeWidth="1.4" />
          {/* Closer gantry */}
          <path d="M1175 242 L1175 128 M1295 242 L1295 128 M1170 134 L1300 134 M1175 146 L1295 146" strokeWidth="1.9" />
          {/* Faint overhead catenary wires curving into fog */}
          <path d="M1140 164 Q1185 156 1225 146 T1350 132" strokeWidth="0.9" strokeOpacity="0.3" />
          <path d="M1180 164 Q1225 156 1265 146 T1395 132" strokeWidth="0.9" strokeOpacity="0.25" />
        </g>

        {/* Soft low ground mist softening the horizon */}
        <rect x="0" y="185" width="1440" height="95" fill="url(#kohraGroundFade)" />
      </svg>
    </div>
  );
}
