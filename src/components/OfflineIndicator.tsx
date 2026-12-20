import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
      <span>أنت حالياً في وضع عدم الاتصال — تُعرض آخر البيانات المحفوظة محلياً وسيُستأنف التحديث عند عودة الشبكة.</span>
    </div>
  );
}
