const CJK_RE = /[\u4e00-\u9fa5]/;

/**
 * Exact-match dictionary for dashboard headings, navigation, tabs, buttons, and labels.
 * Format: '中文': ['English', 'Bahasa Melayu']
 */
export const EXACT_PHRASES = {
  // Brand & Layout
  '大马优品': ['MYYouPin', 'MYYouPin'],
  '返回商城首页': ['Back to Storefront', 'Kembali ke Kedai'],
  '退出当前账号': ['Sign Out', 'Log Keluar'],
  '已登录用户': ['Signed-in User', 'Pengguna Log Masuk'],
  '选品库': ['Sourcing Catalog', 'Katalog Sumber'],
  '消息通知': ['Notifications', 'Notifikasi'],
  '打开侧边栏': ['Open Sidebar', 'Buka Bar Sisi'],

  // Roles
  '超级管理员': ['Super Admin', 'Super Admin'],
  '代理管理员': ['Agent Admin', 'Admin Ejen'],
  '入驻商家': ['Merchant', 'Peniaga'],
  '商家': ['Merchant', 'Peniaga'],
  '平台买家': ['Buyer', 'Pembeli'],
  '买家': ['Buyer', 'Pembeli'],

  // Dashboard Titles & Subtitles
  '买家中心': ['Buyer Center', 'Pusat Pembeli'],
  '管理个人资料、马来西亚收货地址与订单': [
    'Manage profile, Malaysia shipping addresses & orders',
    'Urus profil, alamat penghantaran Malaysia & pesanan',
  ],
  '商家工作台': ['Merchant Dashboard', 'Papan Pemuka Peniaga'],
  '管理店铺商品、库存、订单与营收分析': [
    'Manage store products, inventory, orders & sales analytics',
    'Urus produk kedai, inventori, pesanan & analitik jualan',
  ],
  '代理管理员后台': ['Agent Admin Portal', 'Portal Admin Ejen'],
  '管理所属团队商家、商品与业绩': [
    'Manage team merchants, products & performance',
    'Urus peniaga pasukan, produk & prestasi',
  ],
  '超级管理员后台': ['Super Admin Console', 'Konsol Super Admin'],
  '全平台运营监控、权限管控与财务审核': [
    'Platform-wide operations, permissions & financial review',
    'Pemantauan operasi platform, kebenaran & semakan kewangan',
  ],

  // Buyer Nav
  '我的资料': ['My Profile', 'Profil Saya'],
  '我的钱包': ['My Wallet', 'Dompet Saya'],
  '收货地址': ['Shipping Addresses', 'Alamat Penghantaran'],
  '我的订单': ['My Orders', 'Pesanan Saya'],
  '售后维权': ['After-Sales', 'Khidmat Selepas Jualan'],
  '我的收藏': ['My Wishlist', 'Senarai Hajat'],
  '我的购物车': ['My Cart', 'Troli Saya'],
  '联系客服与商家': ['Support & Chat', 'Sokongan & Sembang'],

  // Merchant Nav
  '经营概览': ['Overview', 'Ringkasan'],
  '店铺资料': ['Store Profile', 'Profil Kedai'],
  '库存管理': ['Inventory & Pricing', 'Inventori & Harga'],
  '订单管理': ['Orders', 'Pesanan'],
  '售后退款': ['After-Sales & Refunds', 'Selepas Jualan & Bayaran Balik'],
  '评价回复': ['Reviews & Q&A', 'Ulasan & Soal Jawab'],
  '资金钱包': ['Wallet & Payouts', 'Dompet & Pengeluaran'],
  '销售分析': ['Sales Analytics', 'Analitik Jualan'],
  '买家与代理沟通': ['Messages & Support', 'Mesej & Sokongan'],

  // Agent Nav
  '团队概览': ['Team Overview', 'Ringkasan Pasukan'],
  '团队商家': ['Team Merchants', 'Peniaga Pasukan'],
  '开通商家账号': ['Create Merchant', 'Daftar Peniaga'],
  '开通新商家': ['Create Merchant', 'Daftar Peniaga'],
  '团队商品': ['Team Products', 'Produk Pasukan'],
  '团队订单': ['Team Orders', 'Pesanan Pasukan'],
  '团队售后监控': ['Team After-Sales', 'Selepas Jualan Pasukan'],
  '团队财务与审核': ['Team Finance & Review', 'Kewangan & Semakan Pasukan'],
  '团队促销发券': ['Team Promotions', 'Promosi Pasukan'],
  '团队销售分析': ['Team Analytics', 'Analitik Pasukan'],
  '公告与通知': ['Announcements', 'Pengumuman & Notifikasi'],
  '商家与总部沟通': ['Team & HQ Support', 'Sokongan Pasukan & HQ'],

  // Admin Nav
  '平台总览': ['Platform Overview', 'Ringkasan Platform'],
  '创建代理账号': ['Create Agent Admin', 'Cipta Admin Ejen'],
  '商家管理': ['Merchants', 'Urus Peniaga'],
  '创建商家账号': ['Create Merchant', 'Cipta Peniaga'],
  '买家管理': ['Buyers', 'Urus Pembeli'],
  '商品与评价': ['Products & Reviews', 'Produk & Ulasan'],
  '分类管理': ['Categories', 'Urus Kategori'],
  '订单审核': ['Order Review', 'Semakan Pesanan'],
  '售后仲裁': ['After-Sales Disputes', 'Timbang Tara Selepas Jualan'],
  '钱包与财务': ['Wallet & Finance', 'Dompet & Kewangan'],
  '优惠券管理': ['Vouchers', 'Urus Baucar'],
  '在线客服': ['Live Support', 'Sokongan Langsung'],
  '消息与公告': ['Notifications & Broadcast', 'Notifikasi & Pengumuman'],
  '平台数据': ['Platform Analytics', 'Analitik Platform'],
  '操作日志': ['Audit Logs', 'Log Audit'],
  '系统设置': ['System Settings', 'Tetapan Sistem'],

  // Common Actions & Statuses
  '保存': ['Save', 'Simpan'],
  '保存修改': ['Save Changes', 'Simpan Perubahan'],
  '保存平台设置': ['Save Settings', 'Simpan Tetapan'],
  '取消': ['Cancel', 'Batal'],
  '关闭': ['Close', 'Tutup'],
  '确认': ['Confirm', 'Sahkan'],
  '删除': ['Delete', 'Padam'],
  '编辑': ['Edit', 'Edit'],
  '改价': ['Edit Price', 'Ubah Harga'],
  '查看': ['View', 'Lihat'],
  '刷新': ['Refresh', 'Muat Semula'],
  '搜索': ['Search', 'Cari'],
  '重置': ['Reset', 'Set Semula'],
  '导出 CSV': ['Export CSV', 'Eksport CSV'],
  '发货单': ['Packing Slip', 'Slip Pembungkusan'],
  '审核通过': ['Approve', 'Luluskan'],
  '拒绝': ['Reject', 'Tolak'],
  '停用': ['Suspend', 'Gantung'],
  '启用': ['Activate', 'Aktifkan'],
  '正常启用': ['Active', 'Aktif'],
  '已停用': ['Suspended', 'Digantung'],
  '待付款': ['Pending Payment', 'Menunggu Bayaran'],
  '已付款': ['Paid', 'Dibayar'],
  '备货中': ['Processing', 'Diproses'],
  '已发货': ['Shipped', 'Dihantar'],
  '已送达': ['Delivered', 'Diterima'],
  '已取消': ['Cancelled', 'Dibatalkan'],
  '已退款': ['Refunded', 'Dikembalikan'],
  '全部': ['All', 'Semua'],
  '全部订单': ['All Orders', 'Semua Pesanan'],
  '待审核': ['Pending Review', 'Menunggu Semakan'],
  '待平台审核': ['Pending Admin Review', 'Menunggu Semakan Admin'],
  '待备货 / 发货': ['To Pack / Ship', 'Untuk Bungkus / Hantar'],
  '待完成 / 下发款项': ['To Complete / Payout', 'Untuk Selesai / Bayaran'],
  '异常挂起': ['Flagged', 'Ditanda'],
  '待处理退款': ['Refund Pending', 'Menunggu Bayaran Balik'],
  '已审核通过': ['Approved', 'Diluluskan'],
  '已拒绝': ['Rejected', 'Ditolak'],
  '待核验转账凭证': ['Pending Payment Proofs', 'Bukti Bayaran Menunggu'],
  '待审核钱包充值': ['Pending Wallet Top-ups', 'Tambah Nilai Menunggu'],
  '待打款提现申请': ['Pending Withdrawals', 'Pengeluaran Menunggu'],
  '待平台审核订单': ['Orders Pending Review', 'Pesanan Menunggu Semakan'],
  '异常挂起 / 待退款订单': ['Flagged / Refund Orders', 'Pesanan Ditanda / Bayaran Balik'],
  '待审核入驻商家': ['Merchants Pending Approval', 'Peniaga Menunggu Kelulusan'],
  '待仲裁售后维权': ['After-Sales Disputes', 'Pertikaian Selepas Jualan'],
  '待处理在线客服': ['Open Support Chats', 'Sembang Sokongan Terbuka'],

  // Wallet & Top-up
  '联系客服充值': ['Contact Support to Top Up', 'Hubungi Sokongan untuk Tambah Nilai'],
  '客服协助': ['Support Assisted', 'Bantuan Sokongan'],
  '联系在线客服充值': ['Contact Live Support to Top Up', 'Hubungi Sokongan Langsung untuk Tambah Nilai'],
  '立即联系在线客服充值': ['Contact Support Now to Top Up', 'Hubungi Sokongan Sekarang'],
  '提交充值申请': ['Submit Top-up Request', 'Hantar Permohonan Tambah Nilai'],
  '提交提现申请': ['Submit Withdrawal Request', 'Hantar Permohonan Pengeluaran'],
  '收支流水': ['Transaction History', 'Sejarah Transaksi'],
  '充值记录': ['Top-up History', 'Rekod Tambah Nilai'],
  '提现记录': ['Withdrawal History', 'Rekod Pengeluaran'],

  // Admin Buyers
  '全平台买家管理': ['Platform Buyer Management', 'Pengurusan Pembeli Platform'],
  '创建单个买家': ['Create Single Buyer', 'Cipta Pembeli Tunggal'],
  '批量生成买家账号': ['Batch Generate Buyers', 'Jana Pembeli Pukal'],
  '创建 / 批量生成买家账号': ['Create / Batch Generate Buyers', 'Cipta / Jana Pembeli Pukal'],
  '重新生成华人名单': ['Regenerate Name List', 'Jana Semula Senarai Nama'],
  '复制全部账号密码': ['Copy All Credentials', 'Salin Semua Akaun'],
  '已复制账号密码': ['Credentials Copied', 'Disalin'],

  // Merchant Inventory & Orders
  '库存与商品售价管理': ['Inventory & Price Management', 'Pengurusan Inventori & Harga'],
  '店铺订单详情查看': ['Store Orders Overview', 'Ringkasan Pesanan Kedai'],
  '仅看低库存预警': ['Low Stock Only', 'Stok Rendah Sahaja'],
  '物流进度': ['Logistics Progress', 'Status Logistik'],
  '提交订单': ['Order Placed', 'Pesanan Dibuat'],
  '付款完成': ['Paid', 'Dibayar'],
  '备货出库': ['Packed & Ready', 'Dibungkus'],
  '物流发货': ['Shipped', 'Dihantar'],
  '确认收货': ['Delivered', 'Diterima'],
  '官方物流查询': ['Track Shipment', 'Jejak Penghantaran'],

  // Analytics
  '本店销售数据分析': ['Store Sales Analytics', 'Analitik Jualan Kedai'],
  '有效成交总额 (GMV)': ['Valid GMV', 'Jumlah Jualan Sah (GMV)'],
  '有效订单数': ['Valid Orders', 'Pesanan Sah'],
  '平均客单价': ['Average Order Value', 'Purata Nilai Pesanan'],
  '商品流量与加购转化漏斗': ['Product Traffic & Conversion Funnel', 'Corong Trafik & Penukaran Produk'],
  '浏览量': ['Views', 'Tontonan'],
  '加购数': ['Add to Cart', 'Tambah ke Troli'],
  '真实销量': ['Actual Sold', 'Jualan Sebenar'],
  '浏览→成交转化率': ['View-to-Order Conv.', 'Kadar Penukaran'],

  // Settings tabs
  '基础参数与默认费率': ['General Settings & Rates', 'Tetapan Umum & Kadar'],
  '物流承运商与按重运费规则': ['Shipping Carriers & Rates', 'Kurier & Kadar Penghantaran'],
  '全站公告与通知推送': ['Broadcast & Notifications', 'Pengumuman & Notifikasi'],
  '平台系统设置': ['Platform System Settings', 'Tetapan Sistem Platform'],
  '联系客服充值跳转网址（选填）': [
    'Support Top-up Redirect URL (Optional)',
    'URL Alih Hala Tambah Nilai Sokongan (Pilihan)',
  ],

  // Sourcing Catalog
  '发布选品商品': ['Publish Sourcing Product', 'Terbitkan Produk Sumber'],
  '编辑选品商品': ['Edit Sourcing Product', 'Edit Produk Sumber'],
  '同第一规格价格': ['Copy 1st Variant Price', 'Salin Harga Varian Pertama'],
  '商品编码 (SKU)': ['Product Code (SKU)', 'Kod Produk (SKU)'],
  '上架状态': ['Listing Status', 'Status Penyenaraian'],
  '立即上架到选品库': ['Publish Immediately', 'Terbitkan Segera'],
  '保存为草稿': ['Save as Draft', 'Simpan sebagai Draf'],
  '商品参数规格': ['Product Specifications', 'Spesifikasi Produk'],
  '商品规格与价格': ['Variants & Pricing', 'Varian & Harga'],
};

/**
 * Phrase-level dictionary for compound strings, dynamic headings, sentences, and placeholders.
 * Sorted longest-first at module initialization so specific compound terms always win.
 */
const RAW_PHRASES = [
  ['买家手机号尾号 4 位及邮箱已受平台隐私保护（完整信息仅平台管理员可见）', 'Last 4 digits of buyer phone & email are masked for privacy (Admin only)', '4 digit terakhir telefon & emel pembeli disembunyikan demi privasi (Admin sahaja)'],
  ['当前页面为只读模式：商家可查看订单、买家姓名、脱敏手机号（尾号 4 位隐藏）、收货地址与物流进度，买家完整联系方式与邮箱已受平台隐私保护；订单状态与物流单号由平台管理员统一处理。', 'Read-only view: merchants can inspect orders, buyer names, masked phone (last 4 digits hidden), shipping addresses & logistics progress. Full buyer contact & email are hidden; order status & tracking are updated by platform admins.', 'Mod baca sahaja: peniaga boleh melihat pesanan, nama pembeli, telefon bertopeng (4 digit terakhir disembunyikan), alamat penghantaran & logistik. Status dikemas kini oleh admin.'],
  ['物流单号尚未录入（由平台管理员审核发货后自动同步显示）', 'Tracking number not yet entered (synced automatically once admin ships)', 'Nombor penjejakan belum dimasukkan (disegerakkan selepas admin menghantar)'],
  ['为保护买家隐私，买家手机号尾号 4 位及邮箱已隐藏（完整信息仅平台管理员可见）。', 'For buyer privacy, the last 4 digits of buyer phone and email are hidden (full details visible to admins only).', 'Demi privasi pembeli, 4 digit terakhir telefon dan emel pembeli disembunyikan (maklumat penuh hanya dilihat oleh admin).'],
  ['查看主商品及各规格 SKU 现货库存；支持修改本店商品与规格售价（仅限改价，库存仅通过选品库采购补充）', 'Inspect product & SKU variant stock; edit selling prices only (stock is replenished via Sourcing Catalog).', 'Semak stok produk & varian SKU; hanya harga jualan boleh diubah (stok ditambah melalui Katalog Sumber).'],
  ['仅统计真实访客浏览、真实加购与实际订单成交转化率', 'Tracks real visitor views, cart additions, and actual order conversion rates', 'Menjejak tontonan pelawat sebenar, tambah troli dan kadar penukaran pesanan'],
  ['在线申请钱包充值、实时查看收支账单并支持余额快捷下单或银行卡提现', 'Request wallet top-ups, view statements, pay with balance, or withdraw to bank', 'Mohon tambah nilai dompet, lihat penyata, bayar dengan baki atau keluarkan ke bank'],
  ['仅限在选品库采购买进商品，不可用于提现，与卖货收益完全独立计算', 'For sourcing catalog purchases only (non-withdrawable), separate from sales earnings', 'Untuk pembelian katalog sumber sahaja (tidak boleh dikeluarkan), berasingan daripada pendapatan jualan'],
  ['买家订单审核完成并下发款项后独立入账，与进货充值钱包分开计算，支持随时银行提现', 'Credited after order settlement, separate from recharge wallet, withdrawable to bank anytime', 'Dikreditkan selepas penyelesaian pesanan, berasingan daripada dompet tambah nilai, boleh dikeluarkan ke bank'],
  ['团队订单完成结算后独立入账，支持随时提现至马来西亚银行账户', 'Credited after team order settlement, withdrawable to Malaysia bank accounts anytime', 'Dikreditkan selepas penyelesaian pesanan pasukan, boleh dikeluarkan ke akaun bank Malaysia'],
  ['充值入账资金，仅限平台业务采购/消费，不可提现', 'Top-up funds for platform purchases only (non-withdrawable)', 'Dana tambah nilai untuk pembelian platform sahaja (tidak boleh dikeluarkan)'],
  ['充值余额可用于站内购物结账扣款，不可提现', 'Top-up balance for store checkout only (non-withdrawable)', 'Baki tambah nilai untuk bayaran kedai sahaja (tidak boleh dikeluarkan)'],
  ['在线客服协助快速充值入账', 'Live support assists with fast top-up', 'Sokongan langsung membantu tambah nilai pantas'],
  ['进货充值钱包（选品库专用）', 'Sourcing Recharge Wallet', 'Dompet Tambah Nilai Sumber'],
  ['卖货收益钱包（可提现）', 'Sales Earnings Wallet (Withdrawable)', 'Dompet Pendapatan Jualan (Boleh Dikeluarkan)'],
  ['代理佣金收益钱包（可提现）', 'Agent Commission Wallet (Withdrawable)', 'Dompet Komisen Ejen (Boleh Dikeluarkan)'],
  ['商城充值消费钱包', 'Store Recharge Wallet', 'Dompet Tambah Nilai Kedai'],
  ['充值至「进货充值钱包」(不可提现)', 'Top Up Sourcing Wallet (Non-withdrawable)', 'Tambah Nilai Dompet Sumber (Tidak Boleh Keluar)'],
  ['在线充值至「商城充值消费钱包」', 'Top Up Store Wallet', 'Tambah Nilai Dompet Kedai'],
  ['从「卖货收益钱包」提现', 'Withdraw from Sales Earnings', 'Keluarkan daripada Pendapatan Jualan'],
  ['从「代理佣金收益钱包」提现', 'Withdraw from Commission Wallet', 'Keluarkan daripada Dompet Komisen'],
  ['选择充值付款方式（与商城支付网关配置同步）', 'Select Top-up Payment Method', 'Pilih Kaedah Pembayaran Tambah Nilai'],
  ['上传转账截图凭证与交易信息（提交后由管理员核验入账）', 'Upload Transfer Receipt & Details (Verified by Admin)', 'Muat Naik Resit Pemindahan & Butiran (Disahkan Admin)'],
  ['上传转账截图 / 电子回单（推荐，支持 JPG / PNG / WebP）', 'Upload Transfer Slip / Receipt (JPG / PNG / WebP)', 'Muat Naik Slip Pemindahan (JPG / PNG / WebP)'],
  ['选择转账截图上传', 'Choose Receipt Image', 'Pilih Gambar Resit'],
  ['重新上传转账截图', 'Re-upload Receipt', 'Muat Naik Semula Resit'],
  ['转账参考号 / Reference No.（选填）', 'Transfer Reference No. (Optional)', 'No. Rujukan Pemindahan (Pilihan)'],
  ['官方银行转账 / 扫码收款信息', 'Official Bank Transfer / QR Details', 'Maklumat Pemindahan Bank / QR Rasmi'],
  ['我的大马优品钱包', 'My MYYouPin Wallet', 'Dompet MYYouPin Saya'],
  ['大马优品商家双钱包中心', 'Merchant Dual-Wallet Center', 'Pusat Dwi-Dompet Peniaga'],
  ['代理管理员双钱包中心', 'Agent Admin Dual-Wallet Center', 'Pusat Dwi-Dompet Admin Ejen'],
  ['我的代理钱包', 'My Agent Wallet', 'Dompet Ejen Saya'],
  ['团队资金与结算', 'Team Finance & Settlements', 'Kewangan & Penyelesaian Pasukan'],
  ['订单收款凭证核验', 'Payment Proof Verification', 'Pengesahan Bukti Bayaran'],
  ['订单分账与结算', 'Order Settlements', 'Penyelesaian Pesanan'],
  ['抽佣与代理分成规则', 'Commission Rules', 'Peraturan Komisen'],
  ['支付网关配置', 'Payment Gateways', 'Gerbang Pembayaran'],
  ['钱包充值审核', 'Top-up Review', 'Semakan Tambah Nilai'],
  ['提现打款审核', 'Withdrawal Review', 'Semakan Pengeluaran'],
  ['全平台钱包列表', 'All User Wallets', 'Semua Dompet Pengguna'],
  ['全站资金流水', 'All Wallet Transactions', 'Semua Transaksi Dompet'],
  ['基础参数与默认费率', 'General Settings & Rates', 'Tetapan Umum & Kadar'],
  ['物流承运商与按重运费规则', 'Shipping Carriers & Rates', 'Kurier & Kadar Penghantaran'],
  ['全站公告与通知推送', 'Broadcast & Notifications', 'Pengumuman & Notifikasi'],
  ['全部账号状态', 'All Account Statuses', 'Semua Status Akaun'],
  ['搜索订单号/买家姓名/运单...', 'Search order #, buyer name, tracking...', 'Cari no. pesanan, nama pembeli, penjejakan...'],
  ['搜索买家姓名、邮箱或手机号码...', 'Search buyer name, email or phone...', 'Cari nama pembeli, e-mel atau telefon...'],
  ['搜索商品名称或 SKU...', 'Search product name or SKU...', 'Cari nama produk atau SKU...'],
  ['近 7 日趋势', 'Last 7 Days Trend', 'Trend 7 Hari Lepas'],
  ['规格 SKU 独立库存', 'Variant SKU Stock', 'Stok Varian SKU'],
  ['该商品未设置独立规格 SKU（使用上方主库存）。', 'No separate SKU variants (uses main stock above).', 'Tiada varian SKU berasingan (guna stok utama di atas).'],
  ['店铺发货装箱单', 'Store Packing Slip', 'Slip Pembungkusan Kedai'],
  ['意向充值', 'Target Top-up', 'Jumlah Tambah Nilai'],
  ['当前状态：', 'Status: ', 'Status: '],
  ['物流公司：', 'Courier: ', 'Kurier: '],
  ['运单号：', 'Tracking #: ', 'No. Penjejakan: '],
  ['发货时间：', 'Shipped: ', 'Dihantar: '],
  ['签收时间：', 'Delivered: ', 'Diterima: '],
  ['平台备注：', 'Admin Note: ', 'Nota Admin: '],
  ['买家姓名：', 'Buyer: ', 'Pembeli: '],
  ['买家留言：', 'Buyer Note: ', 'Nota Pembeli: '],
  ['订单号：', 'Order #: ', 'No. Pesanan: '],
  ['总额：', 'Total: ', 'Jumlah: '],
  ['库存：', 'Stock: ', 'Stok: '],
  ['买家：', 'Buyer: ', 'Pembeli: '],
  ['提问买家：', 'Asked by: ', 'Ditanya oleh: '],
  ['收款人：', 'Recipient: ', 'Penerima: '],
  ['商品名称', 'Product Name', 'Nama Produk'],
  ['当前库存', 'Current Stock', 'Stok Semasa'],
  ['预警线', 'Alert Threshold', 'Ambang Amaran'],
  ['售价', 'Price', 'Harga'],
  ['进货价', 'Wholesale Price', 'Harga Borong'],
  ['建议销售价', 'Suggested Price', 'Harga Cadangan'],
  ['建议售价', 'Suggested Price', 'Harga Cadangan'],
  ['可提现', 'Withdrawable', 'Boleh Dikeluarkan'],
  ['可用余额', 'Available Balance', 'Baki Tersedia'],
  ['冻结中', 'Frozen', 'Dibekukan'],
  ['平台名称', 'Platform Name', 'Nama Platform'],
  ['平台服务费比例', 'Platform Commission', 'Komisen Platform'],
  ['西马标准运费', 'West MY Shipping Fee', 'Caj Penghantaran Semenanjung'],
  ['东马标准运费', 'East MY Shipping Fee', 'Caj Penghantaran Sabah/Sarawak'],
  ['满额免邮门槛', 'Free Shipping Threshold', 'Ambang Penghantaran Percuma'],
  ['客服联系邮箱', 'Support Email', 'E-mel Sokongan'],
  ['维护模式', 'Maintenance Mode', 'Mod Penyelenggaraan'],
  ['全站顶部公告文案', 'Top Announcement Bar Text', 'Teks Pengumuman Atas'],
  ['品牌 Logo URL', 'Brand Logo URL', 'URL Logo Jenama'],
  ['网站 SEO 标题', 'Website SEO Title', 'Tajuk SEO Laman'],
  ['SEO 关键词与描述', 'SEO Keywords & Description', 'Kata Kunci & Penerangan SEO'],
  ['页脚版权文案', 'Footer Copyright Text', 'Teks Hak Cipta Pengaki'],
  ['允许买家公开注册', 'Allow Public Buyer Registration', 'Benarkan Pendaftaran Pembeli Awam'],
  ['允许商家公开注册', 'Allow Public Merchant Registration', 'Benarkan Pendaftaran Peniaga Awam'],
  ['华人姓名', 'Chinese Name', 'Nama'],
  ['登录邮箱', 'Login Email', 'E-mel Log Masuk'],
  ['手机号码', 'Phone Number', 'Nombor Telefon'],
  ['默认密码', 'Default Password', 'Kata Laluan Lalai'],
  ['账号状态', 'Account Status', 'Status Akaun'],
  ['生成数量', 'Quantity', 'Kuantiti'],
  ['邮箱前缀', 'Email Prefix', 'Awalan E-mel'],
  ['邮箱域名', 'Email Domain', 'Domain E-mel'],
  ['确认批量创建', 'Confirm Batch Create', 'Sahkan Cipta Pukal'],
  ['确认创建买家', 'Confirm Create Buyer', 'Sahkan Cipta Pembeli'],
  ['确认开通商家账号', 'Confirm Create Merchant', 'Sahkan Daftar Peniaga'],
  ['商家负责人姓名', 'Merchant Contact Name', 'Nama Penanggungjawab'],
  ['商家登录邮箱', 'Merchant Login Email', 'E-mel Log Masuk Peniaga'],
  ['初始登录密码', 'Initial Password', 'Kata Laluan Awal'],
  ['联系电话', 'Phone', 'No. Telefon'],
  ['店铺名称', 'Store Name', 'Nama Kedai'],
  ['所在州属', 'State', 'Negeri'],
  ['所在城市', 'City', 'Bandar'],
  ['店铺简介', 'Store Description', 'Penerangan Kedai'],
  ['分配所属代理团队', 'Assign Agent Team', 'Tetapkan Pasukan Ejen'],
  ['平台直营商家', 'Platform Direct Merchant', 'Peniaga Langsung Platform'],
  ['已启用', 'Enabled', 'Diaktifkan'],
  ['种官方收款渠道', ' official channels', ' saluran rasmi'],
  ['待创建预览列表', 'Preview List', 'Senarai Pratonton'],
  ['请转账', 'Please transfer', 'Sila pindahkan'],
  ['笔', ' orders', ' pesanan'],
  ['个', '', ''],
  ['选填', 'Optional', 'Pilihan'],
  ['必填', 'Required', 'Wajib'],
  ['创建中...', 'Creating...', 'Mencipta...'],
  ['保存中...', 'Saving...', 'Menyimpan...'],
  ['提交中...', 'Submitting...', 'Menghantar...'],
  ['加载中...', 'Loading...', 'Memuatkan...'],
  ['暂无数据', 'No data available', 'Tiada data'],
  ['暂无记录', 'No records yet', 'Tiada rekod'],
  ['暂无订单', 'No orders yet', 'Tiada pesanan'],
  ['操作', 'Actions', 'Tindakan'],
  ['状态', 'Status', 'Status'],
  ['时间', 'Time', 'Masa'],
  ['金额', 'Amount', 'Jumlah'],
  ['备注', 'Note', 'Nota'],
  ['分类', 'Category', 'Kategori'],
  ['数量', 'Qty', 'Kuantiti'],
  ['小计', 'Subtotal', 'Subjumlah'],
  ['商品', 'Product', 'Produk'],
  ['订单', 'Order', 'Pesanan'],
  ['钱包', 'Wallet', 'Dompet'],
  ['充值', 'Top Up', 'Tambah Nilai'],
  ['提现', 'Withdraw', 'Pengeluaran'],
  ['审核', 'Review', 'Semakan'],
  ['客服', 'Support', 'Sokongan'],
  ['密码', 'Password', 'Kata Laluan'],
  ['邮箱', 'Email', 'E-mel'],
  ['姓名', 'Name', 'Nama'],
  ['电话', 'Phone', 'Telefon'],
  ['地址', 'Address', 'Alamat'],
  ['物流', 'Logistics', 'Logistik'],
  ['详情', 'Details', 'Butiran'],
  ['管理', 'Management', 'Pengurusan'],
  ['设置', 'Settings', 'Tetapan'],
  ['统计', 'Stats', 'Statistik'],
  ['列表', 'List', 'Senarai'],
];

const SORTED_PHRASES = [...RAW_PHRASES].sort((a, b) => b[0].length - a[0].length);

export function translateDashboardText(rawText, lang) {
  if (!rawText || lang === 'zh' || (lang !== 'en' && lang !== 'ms')) {
    return rawText;
  }
  const str = String(rawText);
  if (!CJK_RE.test(str)) {
    return str;
  }

  const leading = str.match(/^\s*/)?.[0] || '';
  const trailing = str.match(/\s*$/)?.[0] || '';
  const core = str.trim();
  const langIdx = lang === 'ms' ? 1 : 0;

  if (EXACT_PHRASES[core]) {
    return `${leading}${EXACT_PHRASES[core][langIdx]}${trailing}`;
  }

  let out = core;
  for (const [zh, en, ms] of SORTED_PHRASES) {
    if (out.includes(zh)) {
      out = out.split(zh).join(lang === 'ms' ? ms : en);
      if (!CJK_RE.test(out)) break;
    }
  }

  if (out !== core) {
    out = out
      .replace(/：/g, ': ')
      .replace(/（/g, ' (')
      .replace(/）/g, ')')
      .replace(/「/g, '"')
      .replace(/」/g, '"')
      .replace(/、/g, ', ')
      .replace(/，/g, ', ')
      .replace(/。/g, '.')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  return `${leading}${out}${trailing}`;
}
