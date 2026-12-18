export const DEFAULT_BUYER_PASSWORD = 'Aa112233';

export const CHINESE_SURNAMES = [
  '陈', '林', '黄', '李', '张', '王', '刘', '吴', '郑', '蔡',
  '杨', '许', '谢', '郭', '洪', '曾', '邱', '廖', '周', '徐',
  '朱', '马', '胡', '高', '梁', '叶', '潘', '苏', '卢', '杜',
  '钟', '何', '罗', '谭', '赖', '方', '姚', '沈', '吕', '邓',
];

export const CHINESE_GIVEN_NAMES = [
  '伟杰', '佳慧', '俊宇', '佩珊', '志豪', '美玲', '家骏', '欣怡', '宇轩', '紫晴',
  '建华', '淑芬', '明哲', '诗涵', '子豪', '雅婷', '冠宇', '心怡', '启铭', '婉婷',
  '永康', '慧敏', '家辉', '思敏', '文杰', '芷若', '嘉豪', '依琳', '振华', '雪儿',
  '伟强', '丽萍', '俊杰', '嘉欣', '天赐', '晓晴', '志远', '韵诗', '国强', '秀英',
  '奕辰', '语嫣', '泽宇', '梦琪', '凯文', '静怡', '浩然', '安琪', '俊熙', '乐瑶',
  '建国', '宝仪', '子轩', '颖欣', '家乐', '咏仪', '瑞祥', '诗琪', '宇航', '佩琪',
];

const MY_MOBILE_PREFIXES = ['011', '012', '013', '014', '016', '017', '018', '019'];

export function generateChineseName(usedNames = new Set(), rng = Math.random) {
  const maxAttempts = 200;
  for (let i = 0; i < maxAttempts; i += 1) {
    const surname = CHINESE_SURNAMES[Math.floor(rng() * CHINESE_SURNAMES.length)];
    const given = CHINESE_GIVEN_NAMES[Math.floor(rng() * CHINESE_GIVEN_NAMES.length)];
    const candidate = `${surname}${given}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
  }
  const surname = CHINESE_SURNAMES[Math.floor(rng() * CHINESE_SURNAMES.length)];
  const given = CHINESE_GIVEN_NAMES[Math.floor(rng() * CHINESE_GIVEN_NAMES.length)];
  const fallback = `${surname}${given}${Math.floor(10 + rng() * 90)}`;
  usedNames.add(fallback);
  return fallback;
}

export function generateMalaysianPhone(rng = Math.random) {
  const prefix = MY_MOBILE_PREFIXES[Math.floor(rng() * MY_MOBILE_PREFIXES.length)];
  const part1 = String(Math.floor(100 + rng() * 900));
  const part2 = String(Math.floor(1000 + rng() * 9000));
  return `${prefix}-${part1}${part2}`;
}

export function buildBatchBuyerAccounts({
  count = 5,
  emailPrefix = 'buyer',
  emailDomain = 'myyoupin-buyer.com',
  password = DEFAULT_BUYER_PASSWORD,
  rng = Math.random,
} = {}) {
  const safeCount = Math.min(50, Math.max(1, Number(count) || 1));
  const cleanPrefix =
    String(emailPrefix || 'buyer')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '') || 'buyer';
  const cleanDomain =
    String(emailDomain || 'myyoupin-buyer.com')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9.-]/g, '') || 'myyoupin-buyer.com';
  const safePassword = String(password || DEFAULT_BUYER_PASSWORD) || DEFAULT_BUYER_PASSWORD;

  const batchTag = Date.now().toString(36).slice(-4);
  const usedNames = new Set();
  const usedEmails = new Set();
  const rows = [];

  for (let i = 0; i < safeCount; i += 1) {
    const full_name = generateChineseName(usedNames, rng);
    const randSuffix = Math.floor(100 + rng() * 900);
    let email = `${cleanPrefix}.${batchTag}${String(i + 1).padStart(2, '0')}${randSuffix}@${cleanDomain}`;
    while (usedEmails.has(email)) {
      email = `${cleanPrefix}.${batchTag}${String(i + 1).padStart(2, '0')}${Math.floor(1000 + rng() * 9000)}@${cleanDomain}`;
    }
    usedEmails.add(email);

    rows.push({
      full_name,
      email,
      phone: generateMalaysianPhone(rng),
      password: safePassword,
    });
  }

  return rows;
}
