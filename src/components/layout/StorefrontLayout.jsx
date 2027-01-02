import { Outlet, useLocation } from 'react-router-dom';
import Navbar from './Navbar.jsx';
import Footer from './Footer.jsx';
import MobileBottomNav from './MobileBottomNav.jsx';
import SupportChatWidget from '../support/SupportChatWidget.jsx';
import AutoTranslateScope from '../common/AutoTranslateScope.jsx';
import AppDownloadBanner from '../common/AppDownloadBanner.jsx';

export default function StorefrontLayout() {
  const location = useLocation();
  return (
    <AutoTranslateScope className="min-h-screen flex flex-col bg-white pb-16 md:pb-0">
      <AppDownloadBanner />
      <Navbar />
      <main className="flex-1 min-w-0">
        <div key={location.pathname} className="page-enter-fade">
          <Outlet />
        </div>
      </main>
      <Footer />
      <MobileBottomNav />
      <SupportChatWidget />
    </AutoTranslateScope>
  );
}
