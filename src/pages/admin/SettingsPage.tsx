import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminApi, getAdminToken, type AdminUser } from '@/services/api/admin.api';
import { BRAND } from '@/constants/brand';
import { PageHead } from '@/components/common/PageHead';
import { Badge } from '@/components/ui/Badge';

type AdminUserWithMobile = AdminUser & { mobile?: string | null };

const fieldLabelClass = 'text-[11px] font-medium uppercase tracking-wider text-[#5B4632]';
const fieldInputClass =
  'mt-1 w-full rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-2 text-sm normal-case tracking-normal text-[#241B13]';

export function SettingsPage() {
  const navigate = useNavigate();
  const [user, setUser] = useState<AdminUserWithMobile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [profileDraft, setProfileDraft] = useState({ full_name: '', email: '', mobile: '', department: '' });
  const [profileConfirmPassword, setProfileConfirmPassword] = useState('');
  const [passwordDraft, setPasswordDraft] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (!getAdminToken()) {
      navigate('/admin/super', { replace: true });
      return;
    }
    let cancelled = false;
    adminApi
      .me()
      .then((res) => {
        if (cancelled) return;
        const fullUser = res.user as AdminUserWithMobile;
        setUser(fullUser);
        setProfileDraft({
          full_name: fullUser.full_name,
          email: fullUser.email,
          mobile: fullUser.mobile ?? '',
          department: fullUser.department ?? '',
        });
      })
      .catch(() => {
        if (!cancelled) navigate('/admin/super', { replace: true });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const handleSaveProfile = async () => {
    if (!user) return;
    if (!profileDraft.full_name.trim()) {
      setBanner(null);
      setError('Full name is required.');
      return;
    }
    const mobile = profileDraft.mobile.trim();
    if (mobile && !/^[+0-9][0-9\s\-()]{6,19}$/.test(mobile)) {
      setBanner(null);
      setError('Enter a valid mobile number, or leave it blank to clear it.');
      return;
    }
    const cleanEmail = profileDraft.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setBanner(null);
      setError('Enter a valid email address.');
      return;
    }
    const emailChanged = cleanEmail !== user.email.trim().toLowerCase();
    if (emailChanged && !profileConfirmPassword) {
      setBanner(null);
      setError('Enter your current password to change your email.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await adminApi.updateMyProfile({
        full_name: profileDraft.full_name.trim(),
        email: cleanEmail,
        mobile,
        department: profileDraft.department.trim(),
        ...(emailChanged ? { current_password: profileConfirmPassword } : {}),
      });
      setUser(res.user as AdminUserWithMobile);
      setProfileDraft((d) => ({ ...d, email: res.user.email }));
      setProfileConfirmPassword('');
      setBanner(emailChanged ? 'Profile updated — sign in with your new email next time.' : 'Profile updated.');
      setError(null);
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (!passwordDraft.current_password) {
      setPasswordError('Enter your current password.');
      return;
    }
    if (passwordDraft.new_password.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (passwordDraft.new_password !== passwordDraft.confirm_password) {
      setPasswordError('New passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      await adminApi.updateMyProfile({
        current_password: passwordDraft.current_password,
        new_password: passwordDraft.new_password,
      });
      setPasswordDraft({ current_password: '', new_password: '', confirm_password: '' });
      setPasswordError(null);
      setBanner('Password changed successfully.');
      setError(null);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Failed to change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Settings — AUREVA" description="Your account settings" />
        Loading settings…
      </div>
    );
  }

  if (!user) return null;

  const isSuper = user.roles.some((r) => r.scope === 'super');

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Settings — AUREVA" description="Your account settings" />
      <div className="mx-auto max-w-4xl space-y-6 px-4 sm:px-6 lg:px-8">
        {banner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            {banner}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          <h2 className="font-editorial text-2xl text-[#241B13]">Profile Details</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className={fieldLabelClass}>
              Full Name
              <input
                type="text"
                value={profileDraft.full_name}
                onChange={(e) => setProfileDraft((d) => ({ ...d, full_name: e.target.value }))}
                className={fieldInputClass}
              />
            </label>
            <label className={fieldLabelClass}>
              Email
              <input
                type="email"
                value={profileDraft.email}
                onChange={(e) => setProfileDraft((d) => ({ ...d, email: e.target.value }))}
                className={fieldInputClass}
              />
              <span className="mt-1 block text-[10px] font-normal normal-case tracking-normal text-[#5B4632]">
                Used to sign in. Changing it requires your current password.
              </span>
            </label>
            <label className={fieldLabelClass}>
              Mobile Number
              <input
                type="tel"
                value={profileDraft.mobile}
                onChange={(e) => setProfileDraft((d) => ({ ...d, mobile: e.target.value }))}
                placeholder="+44 ..."
                className={fieldInputClass}
              />
              <span className="mt-1 block text-[10px] font-normal normal-case tracking-normal text-[#5B4632]">
                Leave blank and save to clear.
              </span>
            </label>
            {profileDraft.email.trim().toLowerCase() !== user.email.trim().toLowerCase() && (
              <label className={fieldLabelClass}>
                Current Password (confirm email change)
                <input
                  type="password"
                  value={profileConfirmPassword}
                  onChange={(e) => setProfileConfirmPassword(e.target.value)}
                  placeholder="Your current password"
                  className={fieldInputClass}
                />
              </label>
            )}
            <label className={fieldLabelClass}>
              Department
              <input
                type="text"
                value={profileDraft.department}
                onChange={(e) => setProfileDraft((d) => ({ ...d, department: e.target.value }))}
                className={fieldInputClass}
              />
            </label>
          </div>
          <div className="mt-3">
            <button
              type="button"
              disabled={savingProfile}
              onClick={handleSaveProfile}
              className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] disabled:opacity-50"
            >
              {savingProfile ? 'Saving…' : 'Save Profile'}
            </button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {user.roles.map((role) => (
              <Badge key={role.id} tone={role.scope === 'super' ? 'gold' : 'charcoal'}>
                {role.name} ({role.scope})
              </Badge>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
          <h2 className="font-editorial text-2xl text-[#241B13]">Change Password</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className={fieldLabelClass}>
              Current Password
              <input
                type="password"
                value={passwordDraft.current_password}
                onChange={(e) => setPasswordDraft((d) => ({ ...d, current_password: e.target.value }))}
                className={fieldInputClass}
              />
            </label>
            <label className={fieldLabelClass}>
              New Password
              <input
                type="password"
                value={passwordDraft.new_password}
                onChange={(e) => setPasswordDraft((d) => ({ ...d, new_password: e.target.value }))}
                placeholder="At least 8 characters"
                className={fieldInputClass}
              />
            </label>
            <label className={fieldLabelClass}>
              Confirm New Password
              <input
                type="password"
                value={passwordDraft.confirm_password}
                onChange={(e) => setPasswordDraft((d) => ({ ...d, confirm_password: e.target.value }))}
                className={fieldInputClass}
              />
            </label>
          </div>
          {passwordError && (
            <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">
              {passwordError}
            </p>
          )}
          <div className="mt-3">
            <button
              type="button"
              disabled={savingPassword}
              onClick={handleChangePassword}
              className="rounded-lg bg-[#241B13] px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] disabled:opacity-50"
            >
              {savingPassword ? 'Changing…' : 'Change Password'}
            </button>
          </div>
        </section>

        {isSuper && (
          <section className="rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6">
            <h2 className="font-editorial text-2xl text-[#241B13]">Business Profile</h2>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              {[
                { label: 'Brand', value: BRAND.name },
                { label: 'Subtitle', value: BRAND.subtitle },
                { label: 'Tagline', value: BRAND.tagline },
                { label: 'Market', value: BRAND.market },
                { label: 'Collection Size', value: `${BRAND.collectionSize} residences` },
                { label: 'Direct Desk Email', value: BRAND.email },
                { label: 'Phone', value: BRAND.phone },
                { label: 'Head Office', value: BRAND.address },
              ].map((row) => (
                <div key={row.label} className="border-b border-[#EAE0D0]/60 pb-2">
                  <dt className="text-[11px] font-medium uppercase tracking-wider text-[#5B4632]">{row.label}</dt>
                  <dd className="mt-0.5 text-sm text-[#241B13]">{row.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[11px] text-[#5B4632]">
              Brand details are configured in code (`src/constants/brand.ts`) — contact your developer to change them.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
