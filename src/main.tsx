import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  const dispatchQuotaExceeded = () => {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  };
  (window as any).gm_authFailure = () => {
    dispatchQuotaExceeded();
  };
  const originalConsoleError = console.error.bind(console);
  console.error = (...args: any[]) => {
    originalConsoleError(...args);
    if (
      args.some(arg => {
        const text =
          typeof arg === 'string'
            ? arg
            : arg instanceof Error
              ? `${arg.name} ${arg.message}`
              : String(arg ?? '');
        return /OverQuotaMapError|QuotaExceededError/i.test(text);
      })
    ) {
      dispatchQuotaExceeded();
    }
  };
}

const isLitePath =
  typeof window !== 'undefined' &&
  (window.location.pathname === '/lite' || window.location.pathname.startsWith('/lite/'));
const isMessengerPath =
  typeof window !== 'undefined' &&
  (window.location.pathname === '/messenger' || window.location.pathname.startsWith('/messenger/'));
const isTradePath =
  typeof window !== 'undefined' &&
  (window.location.pathname === '/trade' || window.location.pathname.startsWith('/trade/'));

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  if (isLitePath) {
    // Register MomiCore Lite's dedicated service worker strictly scoped to /lite/
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/lite/sw.js', { scope: '/lite/' })
        .catch(() => {});
    });
  } else if (isMessengerPath) {
    // Register Momi Messenger's dedicated service worker strictly scoped to /messenger/
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/messenger/sw.js', { scope: '/messenger/' })
        .catch(() => {});
    });
  } else if (isTradePath) {
    // Register Momi Trade's dedicated service worker strictly scoped to /trade/
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/trade/sw.js', { scope: '/trade/' })
        .catch(() => {});
    });
  } else if (import.meta.env.DEV) {
    // Unregister stale root dev service workers only (never remove standalone app SWs)
    navigator.serviceWorker
      .getRegistrations()
      .then(registrations => {
        for (const reg of registrations) {
          if (
            !reg.scope.includes('/lite/') &&
            !reg.scope.includes('/messenger/') &&
            !reg.scope.includes('/trade/')
          ) {
            reg.unregister().catch(() => {});
          }
        }
      })
      .catch(() => {});
  }
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected application error.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('MomiCore Runtime Error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-black text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-zinc-900 border border-zinc-800 rounded-3xl p-6 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-[#FF2442]/20 text-[#FF2442] flex items-center justify-center mx-auto text-xl font-black">
              !
            </div>
            <h2 className="text-lg font-bold">MomiCore recovered from an error</h2>
            <p className="text-xs text-zinc-400 break-words">{this.state.errorMessage}</p>
            <button
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
              className="w-full py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-bold rounded-xl"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
