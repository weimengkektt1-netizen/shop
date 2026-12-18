export const DEFAULT_BUYER_PASSWORD = 'Aa112233';

export const CHINESE_SURNAMES = [
  'Tan', 'Lim', 'Wong', 'Lee', 'Chong', 'Ng', 'Ong', 'Chan', 'Teh', 'Chua',
  'Liew', 'Goh', 'Yap', 'Low', 'Cheah', 'Ho', 'Koh', 'Teo', 'Lau', 'Chin',
  'Sim', 'Foo', 'Yeo', 'Pang', 'Khor', 'Soon', 'Lai', 'Chia', 'Soh', 'Loh',
  'Phua', 'Koo', 'Tey', 'Gan', 'Heng', 'Ooi', 'Beh', 'Ang', 'Saw', 'Chew',
];

export const CHINESE_GIVEN_NAMES = [
  'Wei Jie', 'Jia Hui', 'Jun Yu', 'Pei Shan', 'Zhi Hao', 'Mei Ling', 'Jia Jun', 'Xin Yi', 'Yu Xuan', 'Zi Qing',
  'Jian Hua', 'Shu Fen', 'Ming Zhe', 'Shi Han', 'Zi Hao', 'Ya Ting', 'Guan Yu', 'Xin Ru', 'Qi Ming', 'Wan Ting',
  'Yong Kang', 'Hui Min', 'Kah Fai', 'Si Min', 'Wen Jie', 'Zhi Rou', 'Jia Hao', 'Yi Ling', 'Zhen Hua', 'Xue Er',
  'Wei Qiang', 'Li Ping', 'Jun Jie', 'Jia Xin', 'Tian Ci', 'Xiao Qing', 'Zhi Yuan', 'Yun Shi', 'Kok Seng', 'Siew Ying',
  'Yi Chen', 'Yu Yan', 'Ze Yu', 'Meng Qi', 'Kai Wen', 'Jing Yi', 'Hao Ran', 'An Qi', 'Jun Xi', 'Le Yao',
  'Kah Mun', 'Siew Ling', 'Wei Liang', 'Pui Yee', 'Chun Kit', 'Wai Mun', 'Kok Wai', 'Yee Ling', 'Boon Keat', 'Pei Wen',
];

const MY_MOBILE_PREFIXES = ['011', '012', '013', '014', '016', '017', '018', '019'];

export function generateChineseName(usedNames = new Set(), rng = Math.random) {
  const maxAttempts = 200;
  for (let i = 0; i < maxAttempts; i += 1) {
    const surname = CHINESE_SURNAMES[Math.floor(rng() * CHINESE_SURNAMES.length)];
    const given = CHINESE_GIVEN_NAMES[Math.floor(rng() * CHINESE_GIVEN_NAMES.length)];
    const candidate = `${surname} ${given}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
  }
  const surname = CHINESE_SURNAMES[Math.floor(rng() * CHINESE_SURNAMES.length)];
  const given = CHINESE_GIVEN_NAMES[Math.floor(rng() * CHINESE_GIVEN_NAMES.length)];
  const fallback = `${surname} ${given} ${Math.floor(10 + rng() * 90)}`;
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
