/**
 * Crisp inline-SVG payment & logistics brand badge tiles styled after
 * Shopee Malaysia's footer white-card grid. Zero external hotlinks.
 */

export const PAYMENT_BADGES = [
  {
    id: 'visa',
    name: 'VISA',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="VISA">
        <rect width="120" height="56" fill="#ffffff" />
        <text
          x="60"
          y="38"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="28"
          letterSpacing="-1"
          fill="#1A1F71"
        >
          VISA
        </text>
        <polygon points="22,16 33,16 29,22 24,22" fill="#F7B600" />
      </svg>
    ),
  },
  {
    id: 'mastercard',
    name: 'Mastercard',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="Mastercard">
        <rect width="120" height="56" fill="#ffffff" />
        <circle cx="48" cy="28" r="16" fill="#EB001B" />
        <circle cx="72" cy="28" r="16" fill="#F79E1B" fillOpacity="0.9" />
        <path
          d="M60 15.6a16 16 0 0 1 0 24.8 16 16 0 0 1 0-24.8z"
          fill="#FF5F00"
        />
      </svg>
    ),
  },
  {
    id: 'fpx',
    name: 'FPX',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="FPX">
        <rect width="120" height="56" fill="#ffffff" />
        <polygon points="26,28 38,14 48,28 38,42" fill="#0066B3" />
        <polygon points="34,28 42,18 49,28 42,38" fill="#00A4E4" opacity="0.85" />
        <text
          x="77"
          y="37"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="24"
          fill="#004C97"
        >
          FPX
        </text>
      </svg>
    ),
  },
  {
    id: 'duitnow',
    name: 'DuitNow',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="DuitNow">
        <rect width="120" height="56" fill="#ffffff" />
        <path
          d="M24 14h16c9 0 15 6 15 14s-6 14-15 14H24V14z"
          fill="#ED0066"
        />
        <circle cx="38" cy="28" r="6" fill="#ffffff" />
        <text
          x="83"
          y="27"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="800"
          fontSize="12"
          fill="#ED0066"
        >
          Duit
        </text>
        <text
          x="83"
          y="39"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="800"
          fontSize="12"
          fill="#222222"
        >
          Now
        </text>
      </svg>
    ),
  },
  {
    id: 'cimb',
    name: 'CIMB Bank',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="CIMB Bank">
        <rect width="120" height="56" fill="#ffffff" />
        <rect x="10" y="18" width="20" height="20" rx="2" fill="#EC1D24" />
        <polygon points="15,21 25,28 15,35" fill="#ffffff" />
        <text
          x="72"
          y="33"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="13.5"
          fill="#4A4A4A"
          letterSpacing="0.3"
        >
          CIMB BANK
        </text>
      </svg>
    ),
  },
  {
    id: 'maybank',
    name: 'Maybank',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="Maybank">
        <rect width="120" height="56" fill="#FFC800" rx="4" />
        <circle cx="24" cy="28" r="11" fill="#1A1A1A" />
        <path d="M18 24l6 4 6-4-2 9h-8z" fill="#FFC800" />
        <text
          x="74"
          y="33"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="15.5"
          fill="#1A1A1A"
        >
          Maybank
        </text>
      </svg>
    ),
  },
  {
    id: '7eleven',
    name: '7-Eleven',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="7-Eleven">
        <rect width="120" height="56" fill="#ffffff" />
        <rect x="38" y="8" width="44" height="40" rx="4" fill="#ffffff" stroke="#008061" strokeWidth="2.5" />
        <path d="M47 16h24l-9 24h-7l8-18H47z" fill="#F48120" />
        <rect x="44" y="25" width="32" height="7" fill="#ffffff" />
        <text
          x="60"
          y="31"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="8.5"
          fill="#008061"
        >
          ELEVEN
        </text>
        <rect x="46" y="38" width="28" height="3" fill="#EE2526" />
      </svg>
    ),
  },
  {
    id: 'amex',
    name: 'American Express',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="American Express">
        <rect width="120" height="56" fill="#ffffff" />
        <rect x="34" y="8" width="52" height="40" rx="3" fill="#006FCF" />
        <text
          x="60"
          y="27"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="9"
          fill="#ffffff"
        >
          AMERICAN
        </text>
        <text
          x="60"
          y="38"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="9"
          fill="#ffffff"
        >
          EXPRESS
        </text>
      </svg>
    ),
  },
  {
    id: 'kkmart',
    name: 'KK Super Mart',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="KK Super Mart">
        <rect width="120" height="56" fill="#ffffff" />
        <text
          x="44"
          y="35"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="24"
          fill="#D9232E"
        >
          KK
        </text>
        <text
          x="86"
          y="25"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="800"
          fontSize="10"
          fill="#1D4ED8"
        >
          SUPER
        </text>
        <text
          x="86"
          y="36"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="800"
          fontSize="10"
          fill="#1D4ED8"
        >
          MART
        </text>
      </svg>
    ),
  },
  {
    id: 'gpay',
    name: 'Google Pay',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="Google Pay">
        <rect width="120" height="56" fill="#ffffff" />
        <rect x="14" y="10" width="92" height="36" rx="18" fill="#ffffff" stroke="#D1D5DB" strokeWidth="2" />
        <text
          x="41"
          y="35"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="21"
          fill="#4285F4"
        >
          G
        </text>
        <text
          x="74"
          y="35"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="600"
          fontSize="19"
          fill="#5F6368"
        >
          Pay
        </text>
      </svg>
    ),
  },
  {
    id: 'applepay',
    name: 'Apple Pay',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="Apple Pay">
        <rect width="120" height="56" fill="#ffffff" />
        <rect x="14" y="10" width="92" height="36" rx="8" fill="#ffffff" stroke="#111827" strokeWidth="2" />
        <path
          d="M42 20c1.4-1.7 2.4-4 2.1-6.3-2.1.1-4.6 1.4-6 3.1-1.3 1.5-2.4 3.9-2.1 6.1 2.3.2 4.7-1.2 6-2.9zm2.3 3.4c-3.3-.2-6.1 1.9-7.7 1.9-1.6 0-4-1.8-6.6-1.7-3.4.1-6.5 2-8.2 5-3.5 6.1-.9 15.1 2.5 20 1.7 2.4 3.7 5.1 6.3 5 2.5-.1 3.5-1.6 6.5-1.6s3.9 1.6 6.5 1.6c2.7-.1 4.4-2.5 6.1-4.9 1.9-2.8 2.7-5.5 2.7-5.7-.1-.1-5.2-2-5.3-8-.1-5 4.1-7.4 4.3-7.5-2.4-3.5-6-4-7.1-4.1z"
          transform="translate(18, 8) scale(0.55)"
          fill="#111827"
        />
        <text
          x="74"
          y="35"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="700"
          fontSize="19"
          fill="#111827"
        >
          Pay
        </text>
      </svg>
    ),
  },
  {
    id: 'tng',
    name: "Touch 'n Go eWallet",
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="Touch n Go eWallet">
        <rect width="120" height="56" fill="#005EB8" rx="4" />
        <text
          x="60"
          y="27"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="16"
          fill="#ffffff"
        >
          TNG
        </text>
        <rect x="26" y="33" width="68" height="14" rx="7" fill="#FACC15" />
        <text
          x="60"
          y="43"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="800"
          fontSize="9.5"
          fill="#003D7A"
        >
          eWallet
        </text>
      </svg>
    ),
  },
  {
    id: 'unionpay',
    name: 'UnionPay',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="UnionPay">
        <rect width="120" height="56" fill="#ffffff" />
        <polygon points="24,10 50,10 44,46 18,46" fill="#E21836" />
        <polygon points="48,10 74,10 68,46 42,46" fill="#00447C" />
        <polygon points="72,10 98,10 92,46 66,46" fill="#007B84" />
        <text
          x="60"
          y="28"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="800"
          fontStyle="italic"
          fontSize="11.5"
          fill="#ffffff"
        >
          UnionPay
        </text>
        <text
          x="60"
          y="40"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="700"
          fontSize="9"
          fill="#ffffff"
        >
          银联
        </text>
      </svg>
    ),
  },
  {
    id: 'grabpay',
    name: 'GrabPay',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="GrabPay">
        <rect width="120" height="56" fill="#ffffff" />
        <text
          x="60"
          y="34"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="19"
          fill="#00B14F"
        >
          GrabPay
        </text>
      </svg>
    ),
  },
  {
    id: 'cod',
    name: 'Cash on Delivery (COD)',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="Cash on Delivery">
        <rect width="120" height="56" fill="#ffffff" />
        <rect x="12" y="12" width="96" height="32" rx="6" fill="#0F172A" />
        <text
          x="60"
          y="32"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="13.5"
          fill="#34D399"
        >
          COD 货到付款
        </text>
      </svg>
    ),
  },
];

export const LOGISTICS_BADGES = [
  {
    id: 'spx',
    name: 'SPX Express',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="SPX Express">
        <rect width="120" height="56" fill="#ffffff" />
        <text
          x="60"
          y="37"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="26"
          fill="#EE4D2D"
        >
          SPX
        </text>
        <path d="M22 41h76" stroke="#EE4D2D" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'pos-malaysia',
    name: 'Pos Malaysia',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="Pos Malaysia">
        <rect width="120" height="56" fill="#ffffff" />
        <text
          x="60"
          y="31"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="24"
          fill="#EF232A"
        >
          POS
        </text>
        <text
          x="60"
          y="44"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="800"
          fontSize="10"
          fill="#1D4ED8"
          letterSpacing="1"
        >
          MALAYSIA
        </text>
      </svg>
    ),
  },
  {
    id: 'best-express',
    name: 'BEST Express',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="BEST Express">
        <rect width="120" height="56" fill="#ffffff" />
        <circle cx="24" cy="28" r="10" fill="#1D4ED8" />
        <path d="M20 28l4-5 4 5-4 5z" fill="#EF4444" />
        <text
          x="74"
          y="26"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="15"
          fill="#1E293B"
        >
          BEST
        </text>
        <text
          x="74"
          y="39"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="700"
          fontSize="10.5"
          fill="#EF4444"
        >
          EXPRESS
        </text>
      </svg>
    ),
  },
  {
    id: 'best-cargo',
    name: 'BEST Cargo',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="BEST Cargo">
        <rect width="120" height="56" fill="#ffffff" />
        <circle cx="24" cy="28" r="10" fill="#1D4ED8" />
        <path d="M20 28l4-5 4 5-4 5z" fill="#06B6D4" />
        <text
          x="74"
          y="26"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="15"
          fill="#1E293B"
        >
          BEST
        </text>
        <text
          x="74"
          y="39"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="700"
          fontSize="10.5"
          fill="#0284C7"
        >
          CARGO
        </text>
      </svg>
    ),
  },
  {
    id: 'kex-express',
    name: 'KEX Express',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="KEX Express">
        <rect width="120" height="56" fill="#ffffff" />
        <rect x="14" y="13" width="92" height="22" rx="3" fill="#ffffff" stroke="#F97316" strokeWidth="2" />
        <text
          x="60"
          y="29"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="18"
          fill="#EA580C"
        >
          KEX
        </text>
        <text
          x="60"
          y="46"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="800"
          fontSize="9.5"
          fill="#EA580C"
          letterSpacing="1.2"
        >
          EXPRESS
        </text>
      </svg>
    ),
  },
  {
    id: 'gdex',
    name: 'GDEX',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="GDEX">
        <rect width="120" height="56" fill="#ffffff" />
        <text
          x="49"
          y="36"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="24"
          fill="#1E3A8A"
        >
          GD
        </text>
        <text
          x="84"
          y="36"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="18"
          fill="#DC2626"
        >
          EX
        </text>
      </svg>
    ),
  },
  {
    id: 'citylink',
    name: 'City-Link Express',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="City-Link Express">
        <rect width="120" height="56" fill="#ffffff" />
        <circle cx="24" cy="28" r="11" fill="#F97316" />
        <path d="M18 31l7-8 6 7z" fill="#1E293B" />
        <text
          x="74"
          y="26"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="12"
          fill="#15803D"
        >
          CITY-LINK
        </text>
        <text
          x="74"
          y="39"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="700"
          fontSize="9.5"
          fill="#EA580C"
        >
          Express
        </text>
      </svg>
    ),
  },
  {
    id: 'remobie',
    name: 'remobie',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="remobie">
        <rect width="120" height="56" fill="#ffffff" />
        <text
          x="60"
          y="34"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="800"
          fontSize="19"
          fill="#0D9488"
        >
          remobie
        </text>
      </svg>
    ),
  },
  {
    id: 'instant-delivery',
    name: 'Instant Delivery',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="Instant Delivery">
        <rect width="120" height="56" fill="#ffffff" />
        <text
          x="60"
          y="27"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="15.5"
          fill="#EA580C"
        >
          INSTANT
        </text>
        <text
          x="60"
          y="40"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="800"
          fontSize="10"
          fill="#F97316"
          letterSpacing="1"
        >
          DELIVERY
        </text>
      </svg>
    ),
  },
  {
    id: 'jnt',
    name: 'J&T Express',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="J&T Express">
        <rect width="120" height="56" fill="#E11D48" rx="4" />
        <text
          x="60"
          y="36"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="24"
          fill="#ffffff"
        >
          J&amp;T
        </text>
      </svg>
    ),
  },
  {
    id: 'ninjavan',
    name: 'Ninja Van Malaysia',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="Ninja Van">
        <rect width="120" height="56" fill="#ffffff" />
        <circle cx="24" cy="28" r="11" fill="#DC2626" />
        <rect x="17" y="24" width="14" height="5" rx="2" fill="#ffffff" />
        <text
          x="74"
          y="33"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontSize="13.5"
          fill="#DC2626"
        >
          NINJA VAN
        </text>
      </svg>
    ),
  },
  {
    id: 'dhl',
    name: 'DHL eCommerce',
    renderSvg: () => (
      <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="DHL eCommerce">
        <rect width="120" height="56" fill="#FFCC00" rx="4" />
        <text
          x="60"
          y="36"
          textAnchor="middle"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="24"
          fill="#D40511"
        >
          DHL
        </text>
      </svg>
    ),
  },
];

export const WALLET_BADGE = {
  id: 'wallet',
  name: 'MYYouPin Wallet',
  renderSvg: () => (
    <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="MYYouPin Wallet">
      <rect width="120" height="56" fill="#EE4D2D" rx="4" />
      <rect x="16" y="15" width="28" height="26" rx="4" fill="#ffffff" fillOpacity="0.2" stroke="#ffffff" strokeWidth="2" />
      <circle cx="37" cy="28" r="2.5" fill="#ffffff" />
      <text
        x="79"
        y="27"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="900"
        fontSize="12"
        fill="#ffffff"
      >
        优品钱包
      </text>
      <text
        x="79"
        y="39"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="700"
        fontSize="8.5"
        fill="#FEF08A"
      >
        MY WALLET
      </text>
    </svg>
  ),
};

export const BOOST_BADGE = {
  id: 'boost',
  name: 'Boost eWallet',
  renderSvg: () => (
    <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="Boost eWallet">
      <rect width="120" height="56" fill="#EE2E24" rx="4" />
      <text
        x="60"
        y="36"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="900"
        fontSize="22"
        fill="#ffffff"
      >
        Boost
      </text>
    </svg>
  ),
};

export const BANK_TRANSFER_BADGE = {
  id: 'bank_transfer',
  name: 'Bank Transfer',
  renderSvg: () => (
    <svg viewBox="0 0 120 56" className="w-full h-full" aria-label="Bank Transfer">
      <rect width="120" height="56" fill="#ffffff" />
      <rect x="14" y="12" width="92" height="32" rx="6" fill="#1E293B" />
      <text
        x="60"
        y="32"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="800"
        fontSize="12"
        fill="#F8FAFC"
      >
        银行转账
      </text>
    </svg>
  ),
};

export const PAYMENT_BADGE_MAP = {
  wallet: WALLET_BADGE,
  boost: BOOST_BADGE,
  bank_transfer: BANK_TRANSFER_BADGE,
  ...Object.fromEntries(PAYMENT_BADGES.map((b) => [b.id, b])),
};

export function BadgeTile({ badge, size = 'md' }) {
  const sizeClass =
    size === 'sm'
      ? 'w-[52px] h-[26px]'
      : 'w-[64px] h-[32px]';
  return (
    <div
      title={badge.name}
      className={`${sizeClass} bg-white rounded border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center p-0.5 overflow-hidden shrink-0`}
    >
      {badge.renderSvg()}
    </div>
  );
}
