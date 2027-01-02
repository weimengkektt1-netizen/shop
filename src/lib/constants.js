export const ROLES = {
  SUPER_ADMIN: 'super_admin',
  AGENT_ADMIN: 'agent_admin',
  MERCHANT: 'merchant',
  BUYER: 'buyer',
};

export const ROLE_LABELS = {
  [ROLES.SUPER_ADMIN]: '超级管理员',
  [ROLES.AGENT_ADMIN]: '代理管理员',
  [ROLES.MERCHANT]: '入驻商家',
  [ROLES.BUYER]: '认证买家',
};

export const SELLER_BADGES = {
  STANDARD: 'standard',
  VERIFIED: 'verified',
};

export const SELLER_BADGE_LABELS = {
  [SELLER_BADGES.STANDARD]: '普通卖家',
  [SELLER_BADGES.VERIFIED]: '认证卖家',
};

export const ROLE_DASHBOARD_HOME = {
  [ROLES.SUPER_ADMIN]: '/admin',
  [ROLES.AGENT_ADMIN]: '/agent',
  [ROLES.MERCHANT]: '/merchant',
  [ROLES.BUYER]: '/buyer',
};

export const ACCOUNT_STATUS_LABELS = {
  active: '正常启用',
  suspended: '已停用',
  pending: '待审核',
};

export const ORDER_STATUS_FLOW = [
  'pending',
  'paid',
  'processing',
  'shipped',
  'delivered',
  'refunded',
  'cancelled',
];

export const ORDER_STATUS_LABELS = {
  pending: '待付款',
  paid: '已付款',
  processing: '备货中',
  shipped: '已发货',
  delivered: '已送达',
  refunded: '已退款',
  cancelled: '已取消',
};

export const ADMIN_AUDIT_STATUS_LABELS = {
  pending_review: '待平台审核',
  approved: '审核通过',
  flagged: '异常挂起',
  rejected: '已驳回取消',
};

export const PAYMENT_STATUS_LABELS = {
  paid: '已付款',
  unpaid: '未付款',
  cod_pending: '货到付款待收',
  refund_pending: '待退款',
  refunded: '已退款',
  cancelled: '已取消',
};

export const MY_COURIERS = [
  'SPX Express',
  'Pos Laju',
  'Pos Malaysia / PosLaju',
  'J&T Express',
  'Ninja Van MY',
  'Ninja Van Malaysia',
  'DHL eCommerce',
  'GDEX',
  'BEST Express',
  'BEST Cargo',
  'KEX Express',
  'City-Link Express',
  'remobie',
  'ZeptoExpress / Instant',
  'Instant Delivery (当日达)',
  'Other / Self Pickup',
];

export const PAYMENT_METHODS = [
  { id: 'wallet', label: '大马优品钱包余额支付 (MYYouPin Wallet)', tag: '秒级支付' },
  { id: 'fpx', label: 'FPX 网上银行转账 (全马银行通用)', tag: '推荐' },
  { id: 'duitnow', label: 'DuitNow QR / 实时转账', tag: '秒到账' },
  { id: 'tng', label: "Touch 'n Go eWallet", tag: '热门' },
  { id: 'grabpay', label: 'GrabPay 电子钱包', tag: '' },
  { id: 'boost', label: 'Boost eWallet 电子钱包', tag: '' },
  { id: 'maybank', label: 'Maybank2u / MAE 在线支付', tag: '' },
  { id: 'cimb', label: 'CIMB Clicks / OCTO 在线银行', tag: '' },
  { id: 'visa', label: 'VISA 信用卡 / 扣账卡', tag: '' },
  { id: 'mastercard', label: 'Mastercard 万事达卡', tag: '' },
  { id: 'amex', label: 'American Express 美国运通卡', tag: '' },
  { id: 'unionpay', label: 'UnionPay 银联卡 / 云闪付', tag: '' },
  { id: 'gpay', label: 'Google Pay 快捷支付', tag: '' },
  { id: 'applepay', label: 'Apple Pay 快捷支付', tag: '' },
  { id: '7eleven', label: '7-Eleven 便利店现金代收 (7-Eleven Cash)', tag: '线下代收' },
  { id: 'kkmart', label: 'KK Super Mart 门店现金代收', tag: '线下代收' },
  { id: 'bank_transfer', label: '银行对公转账 (Bank Transfer)', tag: '人工核验' },
  { id: 'cod', label: '货到付款 (Cash on Delivery)', tag: '部分地区支持' },
];

export const MALAYSIA_STATES = [
  { name: 'W.P. Kuala Lumpur', label: '吉隆坡 (Kuala Lumpur)', region: 'west' },
  { name: 'Selangor', label: '雪兰莪 (Selangor)', region: 'west' },
  { name: 'Penang', label: '槟城 (Pulau Pinang)', region: 'west' },
  { name: 'Johor', label: '柔佛 (Johor)', region: 'west' },
  { name: 'Perak', label: '霹雳 (Perak)', region: 'west' },
  { name: 'Melaka', label: '马六甲 (Melaka)', region: 'west' },
  { name: 'Negeri Sembilan', label: '森美兰 (Negeri Sembilan)', region: 'west' },
  { name: 'Pahang', label: '彭亨 (Pahang)', region: 'west' },
  { name: 'Kedah', label: '吉打 (Kedah)', region: 'west' },
  { name: 'Kelantan', label: '吉兰丹 (Kelantan)', region: 'west' },
  { name: 'Terengganu', label: '登嘉楼 (Terengganu)', region: 'west' },
  { name: 'Perlis', label: '玻璃市 (Perlis)', region: 'west' },
  { name: 'W.P. Putrajaya', label: '布城 (Putrajaya)', region: 'west' },
  { name: 'Sabah', label: '沙巴 (Sabah)', region: 'east' },
  { name: 'Sarawak', label: '砂拉越 (Sarawak)', region: 'east' },
  { name: 'W.P. Labuan', label: '纳闽 (Labuan)', region: 'east' },
];

export const EAST_MALAYSIA_STATES = new Set(['Sabah', 'Sarawak', 'W.P. Labuan']);

export const DEFAULT_SITE_LOGO_URL = '/logo.png';
export const DEFAULT_SITE_SLOGAN = '优选好物，品质生活';

export const DEFAULT_PLATFORM_SETTINGS = {
  platform_name: '大马优品 MYYouPin',
  logo_url: DEFAULT_SITE_LOGO_URL,
  seo_title: '大马优品 MYYouPin · 优选好物，品质生活',
  announcement_text: '全马本地直发 · 单店满 RM 69 免运费',
  default_currency: 'MYR',
  free_shipping_threshold_myr: 69,
  west_my_shipping_fee_myr: 8,
  east_my_shipping_fee_myr: 15,
  platform_commission_pct: 5,
  support_email: 'cs@myyoupin.com',
  maintenance_mode: false,
};

export const MIN_WITHDRAWAL_MYR = 100;
export const MAX_WITHDRAWAL_MYR = 50000;

export function validateWithdrawalAmount(amount) {
  const numericAmount = Number(amount);
  if (
    !Number.isFinite(numericAmount) ||
    numericAmount < MIN_WITHDRAWAL_MYR ||
    numericAmount > MAX_WITHDRAWAL_MYR
  ) {
    return {
      valid: false,
      amount: numericAmount,
      error: `单笔提现金额须在 RM ${MIN_WITHDRAWAL_MYR}.00 至 RM ${MAX_WITHDRAWAL_MYR.toLocaleString('en-US')}.00 之间`,
    };
  }
  return { valid: true, amount: Math.round(numericAmount * 100) / 100, error: '' };
}
