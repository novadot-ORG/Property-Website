import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ROUTES } from '@/constants/routes';
import { PageHead } from '@/components/common/PageHead';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { authApi, setGuestSession } from '@/services/api/auth.api';

function safeRedirectPath(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return ROUTES.home;
  return value;
}

const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = safeRedirectPath(searchParams.get('redirect'));
  const bookingReason = searchParams.get('reason') === 'booking';
  const [notice, setNotice] = useState<string | null>(
    bookingReason ? 'Please sign in to complete your reservation — you will return to the villa afterwards.' : null
  );
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'login' | 'forgot-email' | 'forgot-reset'>('login');
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginFormValues) => {
    setError(null);
    try {
      const session = await authApi.login(values);
      if (!session?.token || !session?.user) {
        throw new Error('Sign in failed. Please try again.');
      }
      setGuestSession(session);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : ((err as { message?: string } | null)?.message ??
            'Unable to sign in. Please check your email and password.');
      setError(message);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!resetEmail.trim()) {
      setError('Please enter your email address.');
      return;
    }
    setResetSubmitting(true);
    try {
      const res = await authApi.forgotPassword(resetEmail.trim());
      if (res.resetToken) {
        setResetToken(res.resetToken);
        setMode('forgot-reset');
        setNotice(res.message);
      } else {
        setNotice(res.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process password reset request.');
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!resetToken.trim()) {
      setError('Please enter the reset code.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setResetSubmitting(true);
    try {
      const res = await authApi.resetPassword(resetToken.trim(), newPassword);
      setMode('login');
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setResetSubmitting(false);
    }
  };

  return (
    <>
      <PageHead
        title="Sign In — AUREVA"
        description="Sign in to your AUREVA Guest, Operator, or Admin portal."
        noIndex
      />

      <div className="mx-auto max-w-md px-4 py-20">
        <div className="border border-[#E7E3DA] bg-[#FFFFFF] p-8">
          <p className="text-xs font-medium tracking-[0.16em] uppercase text-[#858B78]">
            Private Access
          </p>
          <h1 className="mt-2 font-editorial text-3xl text-[#171916]">
            {mode === 'login' ? 'Sign In to AUREVA' : 'Reset Your Password'}
          </h1>
          <p className="mt-2 text-sm text-[#343832]">
            {mode === 'login'
              ? 'Access your upcoming itinerary, digital house guide, and concierge requests.'
              : mode === 'forgot-email'
                ? 'Enter your account email to receive a password reset code.'
                : 'Enter your reset code and choose a new password.'}
          </p>

          {mode === 'login' && (
            <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
              <Input
                label="Email"
                type="email"
                autoComplete="email"
                error={errors.email?.message}
                {...register('email')}
              />
              <div>
                <Input
                  label="Password"
                  type="password"
                  autoComplete="current-password"
                  error={errors.password?.message}
                  {...register('password')}
                />
                {import.meta.env.DEV && <div className="mt-1.5 text-right">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setNotice(null);
                      setMode('forgot-email');
                    }}
                    className="text-xs font-medium text-[#5B4632] underline hover:text-[#171916]"
                  >
                    Forgot password?
                  </button>
                </div>}
              </div>

              {error && (
                <div role="alert" className="border border-red-300 bg-red-50 p-3 text-xs text-red-800">
                  {error}
                </div>
              )}

              {notice && (
                <div className="border border-[#C6A46A]/50 bg-[#F7F5EF] p-3 text-xs text-[#171916]">
                  {notice}
                </div>
              )}

              <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={isSubmitting}>
                Sign In
              </Button>
            </form>
          )}

          {mode === 'forgot-email' && (
            <form onSubmit={handleForgotSubmit} className="mt-6 space-y-4" noValidate>
              <Input
                label="Email"
                type="email"
                autoComplete="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
              />

              {error && (
                <div role="alert" className="border border-red-300 bg-red-50 p-3 text-xs text-red-800">
                  {error}
                </div>
              )}

              {notice && (
                <div className="border border-[#C6A46A]/50 bg-[#F7F5EF] p-3 text-xs text-[#171916]">
                  {notice}
                </div>
              )}

              <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={resetSubmitting}>
                Send Reset Code
              </Button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setNotice(null);
                    setMode('login');
                  }}
                  className="text-xs font-medium text-[#5B4632] underline hover:text-[#171916]"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          )}

          {mode === 'forgot-reset' && (
            <form onSubmit={handleResetSubmit} className="mt-6 space-y-4" noValidate>
              <Input
                label="Reset Code"
                type="text"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
              />
              <Input
                label="New Password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <Input
                label="Confirm New Password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />

              {error && (
                <div role="alert" className="border border-red-300 bg-red-50 p-3 text-xs text-red-800">
                  {error}
                </div>
              )}

              {notice && (
                <div className="border border-[#C6A46A]/50 bg-[#F7F5EF] p-3 text-xs text-[#171916]">
                  {notice}
                </div>
              )}

              <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={resetSubmitting}>
                Reset Password
              </Button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setNotice(null);
                    setMode('login');
                  }}
                  className="text-xs font-medium text-[#5B4632] underline hover:text-[#171916]"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-[#343832]">
            New to AUREVA?{' '}
            <Link
              to={`${ROUTES.register}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`}
              className="font-medium text-[#171916] underline"
            >
              Create a guest account
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
