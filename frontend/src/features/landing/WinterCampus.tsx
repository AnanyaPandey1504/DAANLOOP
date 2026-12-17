function Pine({ x, y, scale = 1, pale = false }: { x: number; y: number; scale?: number; pale?: boolean }) {
  return (
    <image
      href="/images/campus/pine.webp"
      x={x - 101 * scale}
      y={y - 189 * scale}
      width={202 * scale}
      height={202 * scale}
      opacity={pale ? 0.52 : 1}
    />
  );
}

function House({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <image
      href="/images/campus/cottage.webp"
      x={x - 126 * scale}
      y={y - 214 * scale}
      width={252 * scale}
      height={252 * scale}
    />
  );
}

export function WinterCampus() {
  return (
    <div className="campus-scene">
      <svg viewBox="0 0 1440 400" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="snowGround" x1="720" y1="160" x2="720" y2="400" gradientUnits="userSpaceOnUse">
            <stop stopColor="#f9fcfd" /><stop offset="1" stopColor="#e9f1f4" />
          </linearGradient>
        </defs>
        <path d="M0 200Q230 110 430 195T850 170T1440 195V400H0Z" fill="#e1edef" />
        <Pine x={70} y={215} scale={.68} pale />
        <Pine x={190} y={205} scale={.52} pale />
        <Pine x={1230} y={215} scale={.65} pale />
        <Pine x={1360} y={228} scale={1.1} pale />
        <ellipse cx="310" cy="270" rx="84" ry="10" fill="#bed3d9" opacity=".52" />
        <House x={310} y={239} scale={.8} />
        <House x={1120} y={241} scale={.67} />
        <path d="M0 264Q190 218 414 258T815 253T1150 255T1440 247V400H0Z" fill="url(#snowGround)" />
        <path d="M698 277q-25 38 18 54t80 69H976q-28-55-143-72t-84-51Z" fill="#dbe8ec" opacity=".75" />
        <g fill="#c0d5db" opacity=".65">
          <path d="M25 320h148v6H49v-3H25ZM1200 326h202v7h-83v4h-95v-5h-24ZM236 288h110v4H236ZM1080 286h110v4h-110Z" />
          <path d="M470 319h19v4h-19zm64 24h24v5h-24zm354-32h18v4h-18zm166 35h24v5h-24z" />
        </g>
        <Pine x={96} y={319} scale={1.25} />
        <Pine x={191} y={311} scale={.77} />
        <Pine x={1290} y={325} scale={1.18} />
        <Pine x={1382} y={354} scale={1.45} />
        <Pine x={459} y={272} scale={.5} pale />
        <ellipse cx="721" cy="302" rx="87" ry="11" fill="#b9cdd2" opacity=".35" />
        <image href="/images/campus-donation-bin.webp" x="636" y="145" width="170" height="170" />
        <image href="/images/campus/sign.webp" x="515" y="160" width="112" height="112" />
        <path d="M565 202h10v-5h4v4h4v4h4v4h-4v4h-4v4h-4v-6h-18v-9z" fill="#547e75" />
        <ellipse cx="997" cy="324" rx="31" ry="5" fill="#cfdee2" />
        <image href="/images/campus/snowman.webp" x="945" y="230" width="104" height="104" />
        <path d="m613 309 8 2m-1 12 8 2m-1 12 8 2m-1 12 8 2" stroke="#b8ced2" strokeWidth="5" strokeLinecap="round" />
        <path d="M0 368q190-24 365 2t350 4t380-4t345-7V400H0Z" fill="#f7fafb" />
      </svg>
    </div>
  );
}
