import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { ElOuedEmblem } from './ElOuedEmblem';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = 'حدث خطأ غير متوقع أثناء عرض البيانات. يرجى إعادة تحميل الصفحة.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed?.error) {
        if (parsed.error.toLowerCase().includes('permission')) {
          friendly =
            'ليست لديك الصلاحية الكافية لتنفيذ هذه العملية. تأكد من تسجيل الدخول بحساب معتمد.';
        } else if (parsed.error.toLowerCase().includes('offline')) {
          friendly =
            'تعذر الاتصال بقاعدة البيانات السحابية حالياً. يرجى التحقق من اتصال الإنترنت ثم إعادة المحاولة.';
        }
      }
    } catch {
      // Non-JSON runtime error keeps safe generic Arabic message
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI ErrorBoundary caught:', error.message, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#FBF7EE] flex items-center justify-center p-6 text-slate-900"
        >
          <div className="max-w-md w-full bg-white rounded-2xl border border-[#E6D5A8] shadow-xl p-8 text-center space-y-5">
            <div className="flex justify-center">
              <ElOuedEmblem className="w-16 h-16" />
            </div>
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-amber-50 text-[#D97706] mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-xl font-extrabold text-[#231A0E]">
                رصد الوادي — تنبيه تقني
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">{this.state.message}</p>
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-5 rounded-xl bg-[#231A0E] hover:bg-[#3A2B16] text-white text-sm font-bold transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 text-[#D4AF37]" />
              إعادة تحميل المنصة
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
