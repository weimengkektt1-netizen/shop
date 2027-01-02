import { Component } from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';
import { captureAppError } from '../../lib/errorMonitor.js';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('页面渲染异常:', error, info);
    captureAppError(error, {
      source: 'ErrorBoundary',
      componentStack: String(info?.componentStack || '').slice(0, 600),
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center p-6 bg-slate-50">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 mx-auto flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-slate-900">页面加载遇到临时异常</h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                {this.state.error?.message || '页面组件发生了意外错误，请尝试刷新页面或返回首页。'}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold transition"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 重新加载
              </button>
              <a
                href={import.meta.env.BASE_URL || '/'}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
              >
                <Home className="w-3.5 h-3.5" /> 返回首页
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
