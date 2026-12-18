import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Mail, ArrowLeft } from 'lucide-react';
import api from '../../services/api.js';

const schema = z.object({
  email: z.string().email('Enter a valid email address'),
});

export function ForgotPasswordPage() {
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });

  const onSubmit = async (values) => {
    setErrorMessage('');
    setStatusMessage('');
    try {
      const res = await api.post('/auth/forgot-password', values);
      setStatusMessage(res.data.message);
    } catch (err) {
      setErrorMessage(err.response?.data?.message || 'Request failed');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
      <div className="card-surface w-full max-w-md p-8">
        <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Login
        </Link>
        <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">Reset your password</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Enter your account email to receive password reset instructions.
        </p>

        {statusMessage && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            {statusMessage}
          </div>
        )}
        {errorMessage && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600 dark:text-slate-300">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input type="email" className="input-field pl-9" placeholder="you@company.com" {...register('email')} />
            </div>
            {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
          </div>
          <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
            {isSubmitting ? 'Submitting...' : 'Send Reset Link'}
          </button>
        </form>
      </div>
    </div>
  );
}
