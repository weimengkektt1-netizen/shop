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

// Public Pages
import HomePage from './pages/public/HomePage.jsx';
import ProductListPage from './pages/public/ProductListPage.jsx';
import CategoriesPage from './pages/public/CategoriesPage.jsx';
import ProductDetailPage from './pages/public/ProductDetailPage.jsx';
import StoreDetailPage from './pages/public/StoreDetailPage.jsx';
import SearchResultsPage from './pages/public/SearchResultsPage.jsx';
import CartPage from './pages/public/CartPage.jsx';
import CheckoutPage from './pages/public/CheckoutPage.jsx';
import PaymentPage from './pages/public/PaymentPage.jsx';
import NotificationsPage from './pages/shared/NotificationsPage.jsx';
import NotificationCenterPanel from './components/notifications/NotificationCenterPanel.jsx';

// Auth Pages
import BuyerLoginPage from './pages/auth/BuyerLoginPage.jsx';
import BuyerRegisterPage from './pages/auth/BuyerRegisterPage.jsx';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage.jsx';
import ResetPasswordPage from './pages/auth/ResetPasswordPage.jsx';

// Buyer Dashboard
import BuyerProfilePage from './pages/buyer/BuyerProfilePage.jsx';
import BuyerAddressesPage from './pages/buyer/BuyerAddressesPage.jsx';
import BuyerOrdersPage from './pages/buyer/BuyerOrdersPage.jsx';
import BuyerOrderDetailPage from './pages/buyer/BuyerOrderDetailPage.jsx';
import BuyerSupportPage from './pages/buyer/BuyerSupportPage.jsx';
import BuyerWishlistPage from './pages/buyer/BuyerWishlistPage.jsx';
import BuyerWalletPage from './pages/buyer/BuyerWalletPage.jsx';
import BuyerAfterSalesPage from './pages/buyer/BuyerAfterSalesPage.jsx';

// Merchant Dashboard
import MerchantOverviewPage from './pages/merchant/MerchantOverviewPage.jsx';
import StoreProfilePage from './pages/merchant/StoreProfilePage.jsx';
import MerchantProductsPage from './pages/merchant/MerchantProductsPage.jsx';
import ProductFormPage from './pages/merchant/ProductFormPage.jsx';
import InventoryPage from './pages/merchant/InventoryPage.jsx';
import MerchantOrdersPage from './pages/merchant/MerchantOrdersPage.jsx';
import MerchantAnalyticsPage from './pages/merchant/MerchantAnalyticsPage.jsx';
import MerchantReviewsPage from './pages/merchant/MerchantReviewsPage.jsx';
import MerchantWalletPage from './pages/merchant/MerchantWalletPage.jsx';
import MerchantAfterSalesPage from './pages/merchant/MerchantAfterSalesPage.jsx';
import MerchantSupportPage from './pages/merchant/MerchantSupportPage.jsx';
import MerchantPromotionsPage from './pages/merchant/MerchantPromotionsPage.jsx';

// Agent Admin Dashboard
import AgentTeamOverviewPage from './pages/agent/AgentTeamOverviewPage.jsx';
import AgentMerchantsPage from './pages/agent/AgentMerchantsPage.jsx';
import CreateMerchantPage from './pages/agent/CreateMerchantPage.jsx';
import AgentMerchantDetailPage from './pages/agent/AgentMerchantDetailPage.jsx';
import AgentProductsPage from './pages/agent/AgentProductsPage.jsx';
import AgentOrdersPage from './pages/agent/AgentOrdersPage.jsx';
import AgentAnalyticsPage from './pages/agent/AgentAnalyticsPage.jsx';
import AgentFinancePage from './pages/agent/AgentFinancePage.jsx';
import AgentSupportPage from './pages/agent/AgentSupportPage.jsx';
import AgentPromotionsPage from './pages/agent/AgentPromotionsPage.jsx';
import AgentAfterSalesPage from './pages/agent/AgentAfterSalesPage.jsx';

// Super Admin Dashboard
import AdminOverviewPage from './pages/admin/AdminOverviewPage.jsx';
import AgentAdminManagementPage from './pages/admin/AgentAdminManagementPage.jsx';
import CreateAgentAdminPage from './pages/admin/CreateAgentAdminPage.jsx';
import AdminMerchantsPage from './pages/admin/AdminMerchantsPage.jsx';
import AdminCreateMerchantPage from './pages/admin/AdminCreateMerchantPage.jsx';
import AdminBuyersPage from './pages/admin/AdminBuyersPage.jsx';
import AdminProductsPage from './pages/admin/AdminProductsPage.jsx';
import AdminCategoriesPage from './pages/admin/AdminCategoriesPage.jsx';
import AdminOrdersPage from './pages/admin/AdminOrdersPage.jsx';
import AdminAnalyticsPage from './pages/admin/AdminAnalyticsPage.jsx';
import SystemSettingsPage from './pages/admin/SystemSettingsPage.jsx';
import AdminSupportPage from './pages/admin/AdminSupportPage.jsx';
import AdminVouchersPage from './pages/admin/AdminVouchersPage.jsx';
import AdminFinancePage from './pages/admin/AdminFinancePage.jsx';
import AdminAuditLogsPage from './pages/admin/AdminAuditLogsPage.jsx';
import AdminAfterSalesPage from './pages/admin/AdminAfterSalesPage.jsx';
import SourcingCatalogPage from './pages/sourcing/SourcingCatalogPage.jsx';
import SourcingProductDetailPage from './pages/sourcing/SourcingProductDetailPage.jsx';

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
  { to: '/merchant/products', label: '商品管理', icon: Package, end: true },
  { to: '/merchant/inventory', label: '库存管理', icon: Boxes },
  { to: '/merchant/orders', label: '订单管理', icon: ClipboardList },
  { to: '/merchant/after-sales', label: '售后退款', icon: Gavel },
  { to: '/merchant/reviews', label: '评价回复', icon: MessageSquare },
  { to: '/merchant/promotions', label: '促销与优惠券', icon: Flame },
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
  { to: '/agent/finance', label: '团队佣金钱包', icon: Wallet },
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
  { to: '/admin/products', label: '商品与评价', icon: Package },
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
              <Route path="products" element={<MerchantProductsPage />} />
              <Route path="products/new" element={<Navigate to="/merchant/products" replace />} />
              <Route path="products/:id/edit" element={<ProductFormPage />} />
              <Route path="inventory" element={<InventoryPage />} />
              <Route path="orders" element={<MerchantOrdersPage />} />
              <Route path="reviews" element={<MerchantReviewsPage />} />
              <Route path="promotions" element={<MerchantPromotionsPage />} />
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
          </ErrorBoundary>
          </WishlistProvider>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
    </LanguageProvider>
  );
}
