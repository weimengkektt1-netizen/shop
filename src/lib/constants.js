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
  'cancelled',
];

export const ORDER_STATUS_LABELS = {
  pending: '待付款',
  paid: '已付款',
  processing: '备货中',
  shipped: '已发货',
  delivered: '已送达',
  cancelled: '已取消',
};

export const PAYMENT_METHODS = [
  { id: 'fpx', label: 'FPX 网上银行转账 (Maybank / CIMB / Public Bank)', tag: '推荐' },
  { id: 'tng', label: "Touch 'n Go eWallet", tag: '即时到账' },
  { id: 'grabpay', label: 'GrabPay 电子钱包', tag: '' },
  { id: 'card', label: 'Visa / Mastercard 信用卡或扣账卡', tag: '' },
  { id: 'cod', label: '货到付款 (Cash on Delivery)', tag: '仅限部分地区' },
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

export const DEFAULT_PLATFORM_SETTINGS = {
  platform_name: '大马优品 MYYouPin',
  default_currency: 'MYR',
  free_shipping_threshold_myr: 69,
  west_my_shipping_fee_myr: 8,
  east_my_shipping_fee_myr: 15,
  platform_commission_pct: 5,
  support_email: 'support@myyoupin.my',
  maintenance_mode: false,
};
