interface GuacoldaCrestProps {
  className?: string;
  /** "card" renders the full crimson backdrop as in the official emblem photo; "shield" keeps corners transparent outside the shield border. */
  variant?: "card" | "shield";
  title?: string;
}

const GREEK_CROSS_PATH =
  "M -5.5 -15 H 5.5 V -5.5 H 15 V 5.5 H 5.5 V 15 H -5.5 V 5.5 H -15 V -5.5 H -5.5 Z";

const LEFT_CROSS_Y = [176, 228, 280, 332];
const RIGHT_CROSS_Y = [70, 122, 176, 228, 280, 332];

export function GuacoldaCrest({
  className = "w-48 h-auto",
  variant = "shield",
  title = "Escudo oficial Liceo Intercultural Técnico Profesional Guacolda de Cholchol",
}: GuacoldaCrestProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 400 456"
      role="img"
      aria-label={title}
      className={className}
    >
      <title>{title}</title>
      <defs>
        <clipPath id="guacolda-kultrun-head-clip">
          <ellipse cx="200" cy="312" rx="85" ry="22.5" />
        </clipPath>
      </defs>

      {variant === "card" && (
        <rect x="0" y="0" width="400" height="456" fill="#A5000E" />
      )}

      {/* Outer Heraldic Shield */}
      <path
        d="M 34 32 H 366 V 306 C 366 382 296 426 200 426 C 104 426 34 382 34 306 Z"
        fill="#A5000E"
        stroke="#FFFFFF"
        strokeWidth="4.5"
        strokeLinejoin="miter"
      />

      {/* Top-Left Hollow Latin Cross */}
      <path
        d="M 63.5 52 H 80.5 V 68 H 95 V 84 H 80.5 V 142 H 63.5 V 84 H 49 V 68 H 63.5 Z"
        fill="#A5000E"
        stroke="#FFFFFF"
        strokeWidth="3.4"
        strokeLinejoin="miter"
      />

      {/* Left Column: 4 Hollow Equal-Armed Crosses */}
      {LEFT_CROSS_Y.map((cy) => (
        <path
          key={`left-${cy}`}
          d={GREEK_CROSS_PATH}
          transform={`translate(72, ${cy})`}
          fill="#A5000E"
          stroke="#FFFFFF"
          strokeWidth="3.3"
          strokeLinejoin="miter"
        />
      ))}

      {/* Right Column: 6 Hollow Equal-Armed Crosses */}
      {RIGHT_CROSS_Y.map((cy) => (
        <path
          key={`right-${cy}`}
          d={GREEK_CROSS_PATH}
          transform={`translate(328, ${cy})`}
          fill="#A5000E"
          stroke="#FFFFFF"
          strokeWidth="3.3"
          strokeLinejoin="miter"
        />
      ))}

      {/* Institutional Typography: LICEO INTERCULTURAL / TÉCNICO PROFESIONAL */}
      <g
        fill="#FFFFFF"
        textAnchor="middle"
        fontFamily="'Plus Jakarta Sans', 'DM Sans', 'Arial Narrow', Arial, sans-serif"
      >
        <text
          x="200"
          y="115"
          fontSize="19.5"
          fontWeight="700"
          letterSpacing="0.3"
          transform="translate(200, 0) scale(0.75, 1.08) translate(-200, 0)"
        >
          LICEO INTERCULTURAL
        </text>
        <text
          x="200"
          y="141"
          fontSize="19.5"
          fontWeight="700"
          letterSpacing="0.3"
          transform="translate(200, 0) scale(0.75, 1.08) translate(-200, 0)"
        >
          TÉCNICO PROFESIONAL
        </text>
      </g>

      {/* Primary Display Name: GUACOLDA (Bold Classical Serif with clean horizontal margin) */}
      <text
        x="200"
        y="184"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="Georgia, 'Times New Roman', serif"
        fontSize="33"
        fontWeight="700"
        letterSpacing="0.6"
        transform="translate(200, 0) scale(0.9, 1.02) translate(-200, 0)"
      >
        GUACOLDA
      </text>

      {/* 7 Radiating Sun Rays above the Kultrún */}
      <g
        stroke="#FFFFFF"
        strokeWidth="3.8"
        strokeLinecap="round"
        fill="none"
      >
        <line x1="200" y1="274" x2="200" y2="202" />
        <line x1="183" y1="276" x2="161" y2="216" />
        <line x1="217" y1="276" x2="239" y2="216" />
        <line x1="158" y1="282" x2="129" y2="234" />
        <line x1="242" y1="282" x2="271" y2="234" />
        <line x1="133" y1="291" x2="112" y2="266" />
        <line x1="267" y1="291" x2="288" y2="266" />
      </g>

      {/* Mapuche Kultrún (3/4 perspective ceremonial drum) */}
      <g fill="none" stroke="#FFFFFF" strokeLinecap="round" strokeLinejoin="round">
        {/* Lower wooden basin */}
        <path
          d="M 113 312 C 122 364 155 375 200 375 C 245 375 278 364 287 312"
          fill="#A5000E"
          strokeWidth="3.8"
        />

        {/* Continuous wavy lashing cord across bowl */}
        <path
          d="M 123 342 Q 137 327 150 347 Q 163 367 175 347 Q 188 327 200 348 Q 212 367 225 347 Q 237 327 250 347 Q 263 367 277 342"
          strokeWidth="3.4"
        />

        {/* Drumhead leather top (parche) */}
        <ellipse
          cx="200"
          cy="312"
          rx="87"
          ry="23.5"
          fill="#A5000E"
          strokeWidth="3.8"
        />

        {/* Meli Witran Mapu interior markings (clipped cleanly inside drumhead) */}
        <g clipPath="url(#guacolda-kultrun-head-clip)" strokeWidth="2.8">
          {/* Primary cardinal axes */}
          <line x1="114" y1="312" x2="286" y2="312" />
          <line x1="200" y1="288" x2="200" y2="336" />

          {/* Four cardinal terminal arcs (Meli Witran Mapu) */}
          <path d="M 134 298 Q 148 312 134 326" />
          <path d="M 266 298 Q 252 312 266 326" />
          <path d="M 186 294 Q 200 301 214 294" />
          <path d="M 186 330 Q 200 323 214 330" />

          {/* Diagonal quadrant cosmic branches & sun/moon/star motifs */}
          <path d="M 164 294 Q 178 303 189 311" />
          <path d="M 236 294 Q 222 303 211 311" />
          <path d="M 164 330 Q 178 321 189 313" />
          <path d="M 236 330 Q 222 321 211 313" />

          {/* Subtle traditional symbols in quadrants */}
          <circle cx="182" cy="306" r="2.6" fill="#A5000E" strokeWidth="2.2" />
          <path d="M 218 303 Q 224 306 218 309" strokeWidth="2.2" />
          <circle cx="222" cy="321" r="2.4" fill="#A5000E" strokeWidth="2.2" />
          <path d="M 176 321 L 182 319 L 179 324" strokeWidth="2.2" />
        </g>
      </g>

      {/* Bottom City Name: CHOLCHOL */}
      <text
        x="200"
        y="405"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="'Plus Jakarta Sans', 'DM Sans', Arial, sans-serif"
        fontSize="21"
        fontWeight="800"
        letterSpacing="1.6"
      >
        CHOLCHOL
      </text>
    </svg>
  );
}
