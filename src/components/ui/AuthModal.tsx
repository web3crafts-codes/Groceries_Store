'use client';

import React, { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { checkPassword, MIN_PASSWORD_LENGTH } from '@/lib/password';
import { X, Mail, Lock, User, CheckCircle2, Phone } from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose }) => {
  const [isSignUp, setIsSignUp] = useState<boolean>(false);
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [fullName, setFullName] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [isAdminRole, setIsAdminRole] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const { login, signup, isConfigured, requestPasswordReset } = useAuth();
  const { showToast } = useToast();

  if (!isOpen) return null;

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      showToast('Enter your registered email or phone number first, then click Forgot password', 'info');
      return;
    }
    const res = await requestPasswordReset(email.trim());
    if (res.success) {
      showToast('A password reset link has been sent to the registered email for this account', 'success');
    } else {
      showToast(res.error || 'Could not send reset email — verify your email or contact support', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!email.trim() || !password || (isSignUp && (!fullName.trim() || !phone.trim()))) {
      const msg = 'Please fill in all required fields';
      setFormError(msg);
      showToast(msg, 'error');
      return;
    }
    if (isSignUp && isConfigured) {
      const verdict = checkPassword(password, email);
      if (!verdict.valid) {
        setFormError(verdict.problems[0]);
        showToast(verdict.problems[0], 'error');
        return;
      }
    }

    setIsSubmitting(true);

    if (isSignUp) {
      const res = await signup(email.trim(), fullName.trim(), phone.trim(), password);
      if (res.success && res.needsConfirmation) {
        const msg = `Account created! Check ${email} for a confirmation link, then sign in.`;
        setFormSuccess(msg);
        showToast(msg, 'success');
        setIsSignUp(false);
      } else if (res.success) {
        showToast(`Account created successfully! Welcome, ${fullName}`, 'success');
        onClose();
      } else {
        const msg = res.error || 'Failed to sign up';
        setFormError(msg);
        showToast(msg, 'error');
      }
    } else {
      const res = await login(email.trim(), password);
      if (res.success) {
        showToast('Logged in successfully!', 'success');
        onClose();
      } else {
        const msg = res.error || 'Failed to log in';
        setFormError(msg);
        showToast(msg, 'error');
      }
    }
    setIsSubmitting(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 sm:p-8 relative border border-slate-100 animate-slide-up">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="mb-6 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#E8F0DC] text-[#174D24] mb-3">
            <User className="w-6 h-6" />
          </div>
          <h3 className="text-2xl font-bold text-slate-900">
            {isSignUp ? 'Create your Account' : 'Welcome to Desi Kirana'}
          </h3>
          <p className="text-sm text-slate-500 mt-1">
            {isSignUp
              ? 'Join Desi Kirana for faster checkout and order tracking'
              : 'Sign in to access your saved basket, past orders, and profile'}
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
              {formError}
            </div>
          )}
          {formSuccess && (
            <div className="p-3 rounded-xl bg-[#E8F0DC] border border-[#174D24]/30 text-xs font-medium text-[#174D24]">
              {formSuccess}
            </div>
          )}
          {isSignUp && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    placeholder="e.g. Ankit Gupta"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number *</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {isSignUp ? 'Email Address *' : 'Email or Phone Number *'}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={isSignUp ? 'email' : 'text'}
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder={isSignUp ? 'you@gmail.com' : 'Email or 10-digit phone number'}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">Password</label>
              {!isSignUp && isConfigured && (
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-[11px] font-semibold text-emerald-600 hover:underline"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder={isSignUp ? `At least ${MIN_PASSWORD_LENGTH} characters` : "••••••••"}
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
              />
            </div>
          </div>

          {/* Self-service admin registration only exists in demo mode. Against a
              real database the role lives in profiles.role and is granted by an
              existing admin — offering a checkbox here would be a privilege
              escalation, and the database would reject it regardless. */}
          {isSignUp && !isConfigured && (
            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="adminCheck"
                checked={isAdminRole}
                onChange={e => setIsAdminRole(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
              />
              <label htmlFor="adminCheck" className="text-xs text-slate-600 select-none cursor-pointer">
                Register as <span className="font-semibold text-amber-700">Admin / Store Staff</span>
              </label>
            </div>
          )}

          {isSignUp && isConfigured && (
            <p className="text-[11px] leading-relaxed text-slate-500 bg-slate-50 border border-slate-200/70 rounded-lg p-2.5">
              New accounts are created as customers. Store staff are promoted by an
              existing administrator.
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 bg-[#174D24] hover:bg-[#1D5E2C] text-white font-semibold rounded-full text-sm transition-all shadow-md disabled:opacity-50"
          >
            {isSubmitting
              ? 'Processing...'
              : isSignUp
              ? 'Create Account'
              : 'Sign In'}
          </button>
        </form>

        <div className="mt-5 text-center text-xs text-slate-500">
          {isSignUp ? (
            <span>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => setIsSignUp(false)}
                className="text-[#174D24] font-semibold hover:underline"
              >
                Sign In
              </button>
            </span>
          ) : (
            <span>
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => setIsSignUp(true)}
                className="text-[#174D24] font-semibold hover:underline"
              >
                Create One
              </button>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
