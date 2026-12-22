import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  isSupabaseConfigured,
  supabase,
  testSupabaseConnection,
} from '../lib/supabase';
import { MUNICIPALITIES, type MunicipalityName, type UserProfile } from '../types/rasd';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  isStaff: boolean;
  isVerified: boolean;
  isPasswordRecovery: boolean;
  cloudReachable: boolean;
  supabaseConfigured: boolean;
  authBusy: boolean;
  authError: string | null;
  authNotice: string | null;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  requestPasswordReset: (email: string) => Promise<boolean>;
  completePasswordReset: (newPassword: string) => Promise<boolean>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
  clearAuthNotice: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeMunicipality(raw: unknown): MunicipalityName {
  if (typeof raw === 'string' && MUNICIPALITIES.includes(raw as MunicipalityName)) {
    return raw as MunicipalityName;
  }
  return 'الوادي';
}

function mapProfileRow(row: Record<string, unknown>, fallbackUser: User): UserProfile | null {
  const rawRole = row.role;
  if (rawRole !== 'admin' && rawRole !== 'field_officer') {
    return null;
  }
  const uid = String(row.id || row.uid || fallbackUser.id);
  const displayName = String(
    row.display_name ||
      row.displayName ||
      row.full_name ||
      fallbackUser.user_metadata?.display_name ||
      fallbackUser.email?.split('@')[0] ||
      'مستخدم المنظومة'
  ).slice(0, 100);
  const email = String(row.email || fallbackUser.email || '').slice(0, 160);
  return {
    uid,
    displayName,
    email,
    role: rawRole,
    municipality: normalizeMunicipality(row.municipality),
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt,
  };
}

function mapSupabaseAuthError(err: unknown): string {
  const msg = ((err as { message?: string })?.message || '').toLowerCase();
  if (msg.includes('invalid login credentials') || msg.includes('invalid_credentials')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (msg.includes('email not confirmed')) {
    return 'لم يتم تأكيد البريد الإلكتروني لهذا الحساب بعد.';
  }
  if (msg.includes('too many requests') || msg.includes('rate limit')) {
    return 'تم تجاوز عدد محاولات الدخول المسموح بها. يرجى الانتظار قليلاً ثم إعادة المحاولة.';
  }
  if (msg.includes('network') || msg.includes('fetch')) {
    return 'تعذر الاتصال بخادم المصادقة. تحقق من اتصال الإنترنت وحاول مجدداً.';
  }
  if (msg.includes('password should be at least')) {
    return 'كلمة المرور قصيرة جداً. يجب أن تتكون من 6 أحرف على الأقل.';
  }
  return 'تعذر إتمام عملية المصادقة حالياً. يرجى المحاولة مرة أخرى.';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(!isSupabaseConfigured);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [cloudReachable, setCloudReachable] = useState<boolean>(isSupabaseConfigured);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const loadStaffProfile = useCallback(async (sbUser: User): Promise<UserProfile | null> => {
    if (!supabase) return null;
    // Anonymous citizen sessions are strictly excluded from staff privileges
    if ((sbUser as { is_anonymous?: boolean }).is_anonymous) {
      return null;
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, email, role, municipality, created_at, updated_at')
      .eq('id', sbUser.id)
      .maybeSingle();

    if (error || !data) {
      return null;
    }
    return mapProfileRow(data as Record<string, unknown>, sbUser);
  }, []);

  const syncSession = useCallback(
    async (session: Session | null) => {
      const sbUser = session?.user ?? null;
      if (!sbUser || (sbUser as { is_anonymous?: boolean }).is_anonymous) {
        setUser(null);
        setProfile(null);
        setAuthReady(true);
        return;
      }

      setUser(sbUser);
      try {
        const loaded = await loadStaffProfile(sbUser);
        setProfile(loaded);
      } catch (err) {
        console.warn('Could not load user profile from Supabase:', err);
        setProfile(null);
      } finally {
        setAuthReady(true);
      }
    },
    [loadStaffProfile]
  );

  useEffect(() => {
    if (!supabase) {
      setCloudReachable(false);
      return;
    }
    const check = () => {
      void testSupabaseConnection().then((ok) => setCloudReachable(ok));
    };
    check();
    window.addEventListener('online', check);
    return () => {
      window.removeEventListener('online', check);
    };
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    let mounted = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        void syncSession(data.session);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false);
      }
      void syncSession(session);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [syncSession]);

  const signInWithEmail = async (email: string, password: string): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);

    if (!supabase) {
      setAuthError(
        'الاتصال بـ Supabase غير مفعّل بعد. يرجى ضبط متغير البيئة VITE_SUPABASE_PUBLISHABLE_KEY.'
      );
      return false;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setAuthError('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
      return false;
    }

    setAuthBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error || !data.user) {
        setAuthError(mapSupabaseAuthError(error));
        return false;
      }

      const loadedProfile = await loadStaffProfile(data.user);
      if (!loadedProfile) {
        // Fail closed: authenticated user without an active admin/field_officer profile cannot enter /admin
        await supabase.auth.signOut();
        setUser(null);
        setProfile(null);
        setAuthError(
          'هذا الحساب لا يملك ملف صلاحيات مفعل (admin أو field_officer) في جدول profiles.'
        );
        return false;
      }

      setUser(data.user);
      setProfile(loadedProfile);
      setIsPasswordRecovery(false);
      return true;
    } catch (err) {
      setAuthError(mapSupabaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  };

  const requestPasswordReset = async (email: string): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);

    if (!supabase) {
      setAuthError('الاتصال بـ Supabase غير مفعّل بعد.');
      return false;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('يرجى إدخال بريد إلكتروني صحيح لاستلام رابط الاستعادة.');
      return false;
    }

    setAuthBusy(true);
    try {
      const redirectTo =
        typeof window !== 'undefined' ? `${window.location.origin}/admin` : undefined;
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo,
      });
      if (error) {
        setAuthError(mapSupabaseAuthError(error));
        return false;
      }
      setAuthNotice(
        'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني في حال وجود حساب مسجّل.'
      );
      return true;
    } catch (err) {
      setAuthError(mapSupabaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  };

  const completePasswordReset = async (newPassword: string): Promise<boolean> => {
    setAuthError(null);
    setAuthNotice(null);

    if (!supabase) {
      setAuthError('الاتصال بـ Supabase غير مفعّل بعد.');
      return false;
    }
    if (newPassword.length < 8) {
      setAuthError('يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.');
      return false;
    }

    setAuthBusy(true);
    try {
      const { data, error } = await supabase.auth.updateUser({ password: newPassword });
      if (error || !data.user) {
        setAuthError(mapSupabaseAuthError(error));
        return false;
      }
      setIsPasswordRecovery(false);
      const loaded = await loadStaffProfile(data.user);
      setUser(data.user);
      setProfile(loaded);
      setAuthNotice('تم تحديث كلمة المرور بنجاح.');
      return true;
    } catch (err) {
      setAuthError(mapSupabaseAuthError(err));
      return false;
    } finally {
      setAuthBusy(false);
    }
  };

  const signOutUser = async () => {
    setAuthError(null);
    setAuthNotice(null);
    if (!supabase) {
      setUser(null);
      setProfile(null);
      return;
    }
    try {
      await supabase.auth.signOut();
      setUser(null);
      setProfile(null);
      setIsPasswordRecovery(false);
    } catch {
      setAuthError('تعذر تسجيل الخروج حالياً.');
    }
  };

  const isStaff = Boolean(
    user &&
      profile &&
      (profile.role === 'admin' || profile.role === 'field_officer')
  );
  const isAdmin = Boolean(user && profile?.role === 'admin');
  const isVerified = Boolean(
    user &&
      isStaff &&
      (user.email_confirmed_at || (user as { confirmed_at?: string }).confirmed_at)
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        isAdmin,
        isStaff,
        isVerified: isStaff && Boolean(isVerified || profile),
        isPasswordRecovery,
        cloudReachable,
        supabaseConfigured: isSupabaseConfigured,
        authBusy,
        authError,
        authNotice,
        signInWithEmail,
        requestPasswordReset,
        completePasswordReset,
        signOutUser,
        clearAuthError: () => setAuthError(null),
        clearAuthNotice: () => setAuthNotice(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
