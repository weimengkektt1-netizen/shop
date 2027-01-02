import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import {
  User,
  MapPin,
  Package,
  ShoppingCart,
  LayoutDashboard,
  Store,
  Boxes,
  ClipboardList,
  BarChart3,
  Users,
  UserPlus,
  Layers,
  Settings,
  Shield,
  Headphones,
  MessageSquare,
  Heart,
  Ticket,
  Wallet,
  ShieldAlert,
  Bell,
  Gavel,
  Flame,
} from 'lucide-react';
import { AuthProvider } from './contexts/AuthContext.jsx';
import { CartProvider } from './contexts/CartContext.jsx';
import { WishlistProvider } from './contexts/WishlistContext.jsx';
import { LanguageProvider } from './contexts/LanguageContext.jsx';
import { ROLES } from './lib/constants.js';

import StorefrontLayout from './components/layout/StorefrontLayout.jsx';
import DashboardLayout from './components/layout/DashboardLayout.jsx';
import RoleGuard from './components/guards/RoleGuard.jsx';
import ErrorBoundary from './components/common/ErrorBoundary.jsx';
import NativeAppBridge from './components/common/NativeAppBridge.jsx';
import ScrollRestorationManager from './components/common/ScrollRestorationManager.jsx';
import RealtimeNotificationHost from './components/notifications/RealtimeNotificationHost.jsx';
import HomePage from './pages/public/HomePage.jsx';

// Lazy-loaded Public Pages
const ProductListPage = lazy(() => import('./pages/public/ProductListPage.jsx'));
const CategoriesPage = lazy(() => import('./pages/public/CategoriesPage.jsx'));
const ProductDetailPage = lazy(() => import('./pages/public/ProductDetailPage.jsx'));
const StoreDetailPage = lazy(() => import('./pages/public/StoreDetailPage.jsx'));
const SearchResultsPage = lazy(() => import('./pages/public/SearchResultsPage.jsx'));
const CartPage = lazy(() => import('./pages/public/CartPage.jsx'));
const CheckoutPage = lazy(() => import('./pages/public/CheckoutPage.jsx'));
const PaymentPage = lazy(() => import('./pages/public/PaymentPage.jsx'));
const NotificationsPage = lazy(() => import('./pages/shared/NotificationsPage.jsx'));
const NotificationCenterPanel = lazy(() =>
  import('./components/notifications/NotificationCenterPanel.jsx')
);

// Lazy-loaded Auth Pages
const BuyerLoginPage = lazy(() => import('./pages/auth/BuyerLoginPage.jsx'));
const BuyerRegisterPage = lazy(() => import('./pages/auth/BuyerRegisterPage.jsx'));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage.jsx'));
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage.jsx'));
const QuickLoginPage = lazy(() => import('./pages/auth/QuickLoginPage.jsx'));

// Lazy-loaded Buyer Dashboard
const BuyerProfilePage = lazy(() => import('./pages/buyer/BuyerProfilePage.jsx'));
const BuyerAddressesPage = lazy(() => import('./pages/buyer/BuyerAddressesPage.jsx'));
const BuyerOrdersPage = lazy(() => import('./pages/buyer/BuyerOrdersPage.jsx'));
const BuyerOrderDetailPage = lazy(() => import('./pages/buyer/BuyerOrderDetailPage.jsx'));
const BuyerSupportPage = lazy(() => import('./pages/buyer/BuyerSupportPage.jsx'));
const BuyerWishlistPage = lazy(() => import('./pages/buyer/BuyerWishlistPage.jsx'));
const BuyerWalletPage = lazy(() => import('./pages/buyer/BuyerWalletPage.jsx'));
const BuyerAfterSalesPage = lazy(() => import('./pages/buyer/BuyerAfterSalesPage.jsx'));

// Lazy-loaded Merchant Dashboard
const MerchantOverviewPage = lazy(() => import('./pages/merchant/MerchantOverviewPage.jsx'));
const StoreProfilePage = lazy(() => import('./pages/merchant/StoreProfilePage.jsx'));
const InventoryPage = lazy(() => import('./pages/merchant/InventoryPage.jsx'));
const MerchantOrdersPage = lazy(() => import('./pages/merchant/MerchantOrdersPage.jsx'));
const MerchantAnalyticsPage = lazy(() => import('./pages/merchant/MerchantAnalyticsPage.jsx'));
const MerchantReviewsPage = lazy(() => import('./pages/merchant/MerchantReviewsPage.jsx'));
const MerchantWalletPage = lazy(() => import('./pages/merchant/MerchantWalletPage.jsx'));
const MerchantAfterSalesPage = lazy(() => import('./pages/merchant/MerchantAfterSalesPage.jsx'));
const MerchantSupportPage = lazy(() => import('./pages/merchant/MerchantSupportPage.jsx'));

// Lazy-loaded Agent Admin Dashboard
const AgentTeamOverviewPage = lazy(() => import('./pages/agent/AgentTeamOverviewPage.jsx'));
const AgentMerchantsPage = lazy(() => import('./pages/agent/AgentMerchantsPage.jsx'));
const CreateMerchantPage = lazy(() => import('./pages/agent/CreateMerchantPage.jsx'));
const AgentMerchantDetailPage = lazy(() => import('./pages/agent/AgentMerchantDetailPage.jsx'));
const AgentProductsPage = lazy(() => import('./pages/agent/AgentProductsPage.jsx'));
const AgentOrdersPage = lazy(() => import('./pages/agent/AgentOrdersPage.jsx'));
const AgentAnalyticsPage = lazy(() => import('./pages/agent/AgentAnalyticsPage.jsx'));
const AgentFinancePage = lazy(() => import('./pages/agent/AgentFinancePage.jsx'));
const AgentSupportPage = lazy(() => import('./pages/agent/AgentSupportPage.jsx'));
const AgentPromotionsPage = lazy(() => import('./pages/agent/AgentPromotionsPage.jsx'));
const AgentAfterSalesPage = lazy(() => import('./pages/agent/AgentAfterSalesPage.jsx'));

// Lazy-loaded Super Admin Dashboard
const AdminOverviewPage = lazy(() => import('./pages/admin/AdminOverviewPage.jsx'));
const AgentAdminManagementPage = lazy(() => import('./pages/admin/AgentAdminManagementPage.jsx'));
const CreateAgentAdminPage = lazy(() => import('./pages/admin/CreateAgentAdminPage.jsx'));
const AdminMerchantsPage = lazy(() => import('./pages/admin/AdminMerchantsPage.jsx'));
const AdminCreateMerchantPage = lazy(() => import('./pages/admin/AdminCreateMerchantPage.jsx'));
const AdminBuyersPage = lazy(() => import('./pages/admin/AdminBuyersPage.jsx'));
const AdminProductsPage = lazy(() => import('./pages/admin/AdminProductsPage.jsx'));
const AdminCategoriesPage = lazy(() => import('./pages/admin/AdminCategoriesPage.jsx'));
const AdminOrdersPage = lazy(() => import('./pages/admin/AdminOrdersPage.jsx'));
const AdminAnalyticsPage = lazy(() => import('./pages/admin/AdminAnalyticsPage.jsx'));
const SystemSettingsPage = lazy(() => import('./pages/admin/SystemSettingsPage.jsx'));
const AdminSupportPage = lazy(() => import('./pages/admin/AdminSupportPage.jsx'));
const AdminVouchersPage = lazy(() => import('./pages/admin/AdminVouchersPage.jsx'));
const AdminFinancePage = lazy(() => import('./pages/admin/AdminFinancePage.jsx'));
const AdminAuditLogsPage = lazy(() => import('./pages/admin/AdminAuditLogsPage.jsx'));
const AdminAfterSalesPage = lazy(() => import('./pages/admin/AdminAfterSalesPage.jsx'));

// Lazy-loaded Sourcing Catalog
const SourcingCatalogPage = lazy(() => import('./pages/sourcing/SourcingCatalogPage.jsx'));
const SourcingProductDetailPage = lazy(() =>
  import('./pages/sourcing/SourcingProductDetailPage.jsx')
);

function RouteLoadingFallback() {
  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      <div className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
    </div>
  );
}

const BUYER_NAV = [
  { to: '/buyer', label: '我的资料', icon: User, end: true },
  { to: '/buyer/wallet', label: '我的钱包', icon: Wallet },
  { to: '/buyer/addresses', label: '收货地址', icon: MapPin },
  { to: '/buyer/orders', label: '我的订单', icon: Package },
  { to: '/buyer/after-sales', label: '售后维权', icon: Gavel },
  { to: '/buyer/wishlist', label: '我的收藏', icon: Heart },
  { to: '/buyer/cart', label: '我的购物车', icon: ShoppingCart },
  { to: '/buyer/notifications', label: '消息通知', icon: Bell },
  { to: '/buyer/support', label: '联系客服与商家', icon: Headphones },
];

const MERCHANT_NAV = [
  { to: '/merchant', label: '经营概览', icon: LayoutDashboard, end: true },
  { to: '/merchant/store', label: '店铺资料', icon: Store },
  { to: '/merchant/inventory', label: '库存管理', icon: Boxes },
  { to: '/merchant/orders', label: '订单管理', icon: ClipboardList },
  { to: '/merchant/after-sales', label: '售后退款', icon: Gavel },
  { to: '/merchant/reviews', label: '评价回复', icon: MessageSquare },
  { to: '/merchant/wallet', label: '资金钱包', icon: Wallet },
  { to: '/merchant/analytics', label: '销售分析', icon: BarChart3 },
  { to: '/merchant/notifications', label: '消息通知', icon: Bell },
  { to: '/merchant/support', label: '买家与代理沟通', icon: Headphones },
];

const AGENT_NAV = [
  { to: '/agent', label: '团队概览', icon: LayoutDashboard, end: true },
  { to: '/agent/merchants', label: '团队商家', icon: Store, end: true },
  { to: '/agent/merchants/new', label: '开通商家账号', icon: UserPlus },
  { to: '/agent/products', label: '团队商品', icon: Package },
  { to: '/agent/orders', label: '团队订单', icon: ClipboardList },
  { to: '/agent/after-sales', label: '团队售后监控', icon: Gavel },
  { to: '/agent/finance', label: '团队财务与审核', icon: Wallet },
  { to: '/agent/promotions', label: '团队促销发券', icon: Flame },
  { to: '/agent/analytics', label: '团队销售分析', icon: BarChart3 },
  { to: '/agent/notifications', label: '公告与通知', icon: Bell },
  { to: '/agent/support', label: '商家与总部沟通', icon: Headphones },
];

const ADMIN_NAV = [
  { to: '/admin', label: '平台总览', icon: LayoutDashboard, end: true },
  { to: '/admin/agents', label: '代理管理员', icon: Shield, end: true },
  { to: '/admin/agents/new', label: '创建代理账号', icon: UserPlus },
  { to: '/admin/merchants', label: '商家管理', icon: Store, end: true },
  { to: '/admin/merchants/new', label: '创建商家账号', icon: UserPlus },
  { to: '/admin/buyers', label: '买家管理', icon: Users },
  { to: '/admin/products', label: '商品、评价与问答', icon: Package },
  { to: '/sourcing', label: '选品库代进货', icon: Boxes },
  { to: '/admin/categories', label: '分类管理', icon: Layers },
  { to: '/admin/orders', label: '订单审核', icon: ClipboardList },
  { to: '/admin/after-sales', label: '售后仲裁', icon: Gavel },
  { to: '/admin/finance', label: '钱包与财务', icon: Wallet },
  { to: '/admin/vouchers', label: '优惠券管理', icon: Ticket },
  { to: '/admin/support', label: '在线客服', icon: MessageSquare },
  { to: '/admin/notifications', label: '消息与公告', icon: Bell },
  { to: '/admin/analytics', label: '平台数据', icon: BarChart3 },
  { to: '/admin/logs', label: '操作日志', icon: ShieldAlert },
  { to: '/admin/settings', label: '系统设置', icon: Settings },
];

export default function App() {
  return (
    <LanguageProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AuthProvider>
        <CartProvider>
          <WishlistProvider>
          <ErrorBoundary>
          <NativeAppBridge />
          <ScrollRestorationManager />
          <RealtimeNotificationHost />
          <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            {/* Public Storefront */}
            <Route element={<StorefrontLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/products" element={<ProductListPage />} />
              <Route path="/products/:slug" element={<ProductDetailPage />} />
              <Route path="/categories" element={<CategoriesPage />} />
              <Route path="/stores/:slug" element={<StoreDetailPage />} />
              <Route path="/search" element={<SearchResultsPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/payment/:paymentRef" element={<PaymentPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/login" element={<BuyerLoginPage />} />
              <Route path="/register" element={<BuyerRegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/quick-login" element={<QuickLoginPage />} />
              <Route
                path="/sourcing"
                element={
                  <RoleGuard
                    allowedRoles={[ROLES.SUPER_ADMIN, ROLES.AGENT_ADMIN, ROLES.MERCHANT]}
                  >
                    <SourcingCatalogPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/sourcing/:id"
                element={
                  <RoleGuard
                    allowedRoles={[ROLES.SUPER_ADMIN, ROLES.AGENT_ADMIN, ROLES.MERCHANT]}
                  >
                    <SourcingProductDetailPage />
                  </RoleGuard>
                }
              />
            </Route>

            {/* Buyer Dashboard */}
            <Route
              path="/buyer"
              element={
                <RoleGuard allowedRoles={[ROLES.BUYER, ROLES.SUPER_ADMIN]}>
                  <DashboardLayout
                    title="买家中心"
                    subtitle="管理个人资料、马来西亚收货地址与订单"
                    navItems={BUYER_NAV}
                  />
                </RoleGuard>
              }
            >
              <Route index element={<BuyerProfilePage />} />
              <Route path="wallet" element={<BuyerWalletPage />} />
              <Route path="addresses" element={<BuyerAddressesPage />} />
              <Route path="orders" element={<BuyerOrdersPage />} />
              <Route path="orders/:id" element={<BuyerOrderDetailPage />} />
              <Route path="after-sales" element={<BuyerAfterSalesPage />} />
              <Route path="notifications" element={<NotificationCenterPanel />} />
              <Route path="wishlist" element={<BuyerWishlistPage />} />
              <Route path="cart" element={<CartPage />} />
              <Route path="support" element={<BuyerSupportPage />} />
            </Route>

            {/* Merchant Dashboard */}
            <Route
              path="/merchant"
              element={
                <RoleGuard allowedRoles={[ROLES.MERCHANT]}>
                  <DashboardLayout
                    title="商家工作台"
                    subtitle="仅访问和管理本店商品、库存与订单"
                    navItems={MERCHANT_NAV}
                  />
                </RoleGuard>
              }
            >
              <Route index element={<MerchantOverviewPage />} />
              <Route path="store" element={<StoreProfilePage />} />
              <Route path="products" element={<Navigate to="/merchant" replace />} />
              <Route path="products/*" element={<Navigate to="/merchant" replace />} />
              <Route path="inventory" element={<InventoryPage />} />
              <Route path="orders" element={<MerchantOrdersPage />} />
              <Route path="reviews" element={<MerchantReviewsPage />} />
              <Route path="promotions" element={<Navigate to="/merchant" replace />} />
              <Route path="promotions/*" element={<Navigate to="/merchant" replace />} />
              <Route path="wallet" element={<MerchantWalletPage />} />
              <Route path="after-sales" element={<MerchantAfterSalesPage />} />
              <Route path="notifications" element={<NotificationCenterPanel />} />
              <Route path="support" element={<MerchantSupportPage />} />
              <Route path="analytics" element={<MerchantAnalyticsPage />} />
            </Route>

            {/* Agent Admin Dashboard */}
            <Route
              path="/agent"
              element={
                <RoleGuard allowedRoles={[ROLES.AGENT_ADMIN]}>
                  <DashboardLayout
                    title="代理团队管理台"
                    subtitle="仅管理本团队商家、商品与销售数据"
                    navItems={AGENT_NAV}
                  />
                </RoleGuard>
              }
            >
              <Route index element={<AgentTeamOverviewPage />} />
              <Route path="merchants" element={<AgentMerchantsPage />} />
              <Route path="merchants/new" element={<CreateMerchantPage />} />
              <Route path="merchants/:id" element={<AgentMerchantDetailPage />} />
              <Route path="products" element={<AgentProductsPage />} />
              <Route path="orders" element={<AgentOrdersPage />} />
              <Route path="after-sales" element={<AgentAfterSalesPage />} />
              <Route path="finance" element={<AgentFinancePage />} />
              <Route path="promotions" element={<AgentPromotionsPage />} />
              <Route path="notifications" element={<NotificationCenterPanel />} />
              <Route path="support" element={<AgentSupportPage />} />
              <Route path="analytics" element={<AgentAnalyticsPage />} />
            </Route>

            {/* Super Admin Dashboard */}
            <Route
              path="/admin"
              element={
                <RoleGuard allowedRoles={[ROLES.SUPER_ADMIN]}>
                  <DashboardLayout
                    title="超级管理员控制台"
                    subtitle="全平台最高权限 · 管理代理、商家、买家、类目与设置"
                    navItems={ADMIN_NAV}
                  />
                </RoleGuard>
              }
            >
              <Route index element={<AdminOverviewPage />} />
              <Route path="agents" element={<AgentAdminManagementPage />} />
              <Route path="agents/new" element={<CreateAgentAdminPage />} />
              <Route path="merchants" element={<AdminMerchantsPage />} />
              <Route path="merchants/new" element={<AdminCreateMerchantPage />} />
              <Route path="buyers" element={<AdminBuyersPage />} />
              <Route path="products" element={<AdminProductsPage />} />
              <Route path="categories" element={<AdminCategoriesPage />} />
              <Route path="orders" element={<AdminOrdersPage />} />
              <Route path="after-sales" element={<AdminAfterSalesPage />} />
              <Route path="finance" element={<AdminFinancePage />} />
              <Route path="notifications" element={<NotificationCenterPanel />} />
              <Route path="vouchers" element={<AdminVouchersPage />} />
              <Route path="support" element={<AdminSupportPage />} />
              <Route path="analytics" element={<AdminAnalyticsPage />} />
              <Route path="logs" element={<AdminAuditLogsPage />} />
              <Route path="settings" element={<SystemSettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
          </ErrorBoundary>
          </WishlistProvider>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
    </LanguageProvider>
  );
}
