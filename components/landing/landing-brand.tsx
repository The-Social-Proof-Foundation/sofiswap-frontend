const grooves = Array.from({ length: 100 }, (_, i) => {
  const y = 159 * Math.sin((i / 99 - 0.5) * Math.PI);
  return `M${Math.sqrt(160 ** 2 - y ** 2).toFixed(2)} ${y.toFixed(2)}h36`;
}).join('');

function Coin({ symbol, transform }: { symbol: 'swap' | 'btc' | 'eth'; transform: string }) {
  const mint = symbol === 'swap';
  return (
    <g transform={transform}>
      <path d="M0 -160H36A160 160 0 0 1 36 160H0Z" fill="url(#edge)" />
      <path d={grooves} stroke="#03170d" strokeWidth="2.2" opacity=".75" />
      <circle r="160" fill="url(#rim)" stroke="white" strokeWidth="1.5" />
      <circle r="153" fill={mint ? 'url(#mint)' : 'url(#silver)'} stroke="#263d30" strokeWidth="2" />
      <circle r="141" fill="none" stroke="#193523" opacity=".4" />
      <circle r="139" fill="none" stroke="white" opacity=".65" />
      <g transform="rotate(-12)" fill="#101b16">
        {mint ? (
          <g transform="scale(.215) translate(-573 -573)" clipPath="url(#disc)">
            <path d="M657 1051V884H-474V656H657V489L1012 770Z M489 94V261H1620V489H489V656L134 375Z" />
          </g>
        ) : symbol === 'btc' ? (
          <path
            fillRule="evenodd"
            d="M-69 -76H-31V-105H-13V-76H4V-105H22V-75C73 -70 77 -25 49 -7C89 7 79 70 22 75V105H4V76H-13V105H-31V76H-69V53H-50V-53H-69ZM-17 -52V-13H6C44 -13 44 -52 6 -52ZM-17 10V52H9C54 52 54 10 9 10Z"
          />
        ) : (
          <>
            <path d="M0 -112L-70 3L0 43L70 3ZM-70 16L0 114L70 16L0 57Z" />
            <path d="M0 -112V43L70 3ZM0 57V114L70 16Z" fill="#536159" />
          </>
        )}
      </g>
    </g>
  );
}

export function BrandOrbit() {
  return (
    <svg viewBox="0 0 640 540" className="orbit w-full overflow-visible" aria-hidden>
      <defs>
        <clipPath id="disc">
          <circle cx="573" cy="573" r="573" />
        </clipPath>
        <linearGradient id="mint" x2=".75" y2="1">
          <stop stopColor="#effff0" />
          <stop offset=".42" stopColor="#a2faa8" />
          <stop offset=".76" stopColor="#60c67a" />
          <stop offset="1" stopColor="#afffbc" />
        </linearGradient>
        <linearGradient id="silver" x2=".8" y2="1">
          <stop stopColor="white" />
          <stop offset=".65" stopColor="#9caaa4" />
          <stop offset="1" stopColor="#eaf5eb" />
        </linearGradient>
        <linearGradient id="rim" x2=".9" y2=".6">
          <stop stopColor="white" />
          <stop offset=".45" stopColor="#638170" />
          <stop offset=".7" stopColor="white" />
          <stop offset="1" stopColor="#62846c" />
        </linearGradient>
        <linearGradient id="edge" x2="0" y2="1">
          <stop stopColor="#16251d" />
          <stop offset=".26" stopColor="#74977b" />
          <stop offset=".42" stopColor="#edfff0" />
          <stop offset=".6" stopColor="#71997e" />
          <stop offset=".78" stopColor="#203027" />
          <stop offset="1" stopColor="#bbdfc1" />
        </linearGradient>
        <path id="spark" d="M0 -23Q2 -2 19 0Q2 2 0 23Q-2 2 -19 0Q-2 -2 0 -23" />
      </defs>
      <g transform="translate(326 270) rotate(-25)" fill="none" stroke="currentColor" strokeOpacity=".28">
        <ellipse rx="349" ry="150" />
        <ellipse rx="294" ry="205" strokeDasharray="3 7" />
        <ellipse rx="382" ry="104" strokeOpacity=".14" />
      </g>
      <g fill="currentColor">
        <use href="#spark" x="171" y="90" />
        <use href="#spark" x="507" y="401" />
        <circle cx="83" cy="282" r="4" />
        <circle cx="424" cy="63" r="3" />
        <circle cx="582" cy="290" r="5" />
        <circle cx="297" cy="486" r="3" />
      </g>
      <g className="coin">
        <Coin symbol="swap" transform="translate(304 263) rotate(26) scale(.94 1.13)" />
      </g>
      <Coin symbol="btc" transform="translate(535 111) rotate(-24) scale(.33 .38)" />
      <Coin symbol="eth" transform="translate(103 414) rotate(30) scale(.27 .32)" />
    </svg>
  );
}
