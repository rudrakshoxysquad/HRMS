import { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import api from '../../services/api.js';
import { useToast } from '../../context/ToastContext.jsx';

const schema = z
  .object({
    token: z.string().min(10, 'Reset token is required'),
    newPassword: z.string().min(8, 'Minimum 8 characters required'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [errorMessage, setErrorMessage] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { token: searchParams.get('token') || '' },
  });

  const onSubmit = async (values) => {
    setErrorMessage('');
    try {
      await api.post('/auth/reset-password', {
        token: values.token,
        newPassword: values.newPassword,
      });
      toast.success('Password reset complete. Please sign in.');
      navigate('/login');
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Unable to reset password');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
      <div className="card-surface w-full max-w-md p-8">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Set New Password</h1>
        <p className="mt-1 text-sm text-slate-500">Choose a strong password for your account.</p>

        {errorMessage && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Reset Token</label>
            <input type="text" className="input-field" {...register('token')} />
            {errors.token && <p className="mt-1 text-xs text-rose-600">{errors.token.message}</p>}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">New Password</label>
            <input type="password" className="input-field" {...register('newPassword')} />
            {errors.newPassword && <p className="mt-1 text-xs text-rose-600">{errors.newPassword.message}</p>}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Confirm Password</label>
            <input type="password" className="input-field" {...register('confirmPassword')} />
            {errors.confirmPassword && <p className="mt-1 text-xs text-rose-600">{errors.confirmPassword.message}</p>}
          </div>
          <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
            {isSubmitting ? 'Resetting...' : 'Reset Password'}
          </button>
          <div className="text-center">
            <Link to="/login" className="text-xs font-medium text-brand-600 hover:underline">
              Return to Sign In
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
