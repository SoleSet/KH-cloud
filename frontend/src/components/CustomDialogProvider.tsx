'use client';

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, HelpCircle, X } from 'lucide-react';

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  isDanger?: boolean;
}

interface AlertOptions {
  title?: string;
  message: string;
  confirmText?: string;
  type?: 'info' | 'success' | 'warning' | 'error';
}

interface CustomDialogContextType {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  alert: (options: AlertOptions | string, legacyMessage?: string) => Promise<void>;
}

const CustomDialogContext = createContext<CustomDialogContextType | null>(null);

export function useDialog() {
  const context = useContext(CustomDialogContext);
  if (!context) {
    throw new Error('useDialog must be used within a CustomDialogProvider');
  }
  return context;
}

interface DialogState {
  type: 'confirm' | 'alert';
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  isDanger?: boolean;
  alertType?: 'info' | 'success' | 'warning' | 'error';
  resolve: (value: any) => void;
}

export default function CustomDialogProvider({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    if (dialog) {
      const timer = setTimeout(() => setAnimate(true), 20);
      return () => clearTimeout(timer);
    } else {
      setAnimate(false);
    }
  }, [dialog]);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setDialog({
        type: 'confirm',
        title: options.title || 'Confirm Action',
        message: options.message,
        confirmText: options.confirmText || 'Confirm',
        cancelText: options.cancelText || 'Cancel',
        isDanger: options.isDanger || false,
        resolve,
      });
    });
  }, []);

  const alert = useCallback((options: AlertOptions | string, legacyMessage?: string) => {
    let opts: AlertOptions;
    if (typeof options === 'string') {
      if (typeof legacyMessage === 'string') {
        const isErr = options.toLowerCase().includes('error') || options.toLowerCase().includes('fail');
        opts = {
          title: options,
          message: legacyMessage,
          type: isErr ? 'error' : 'info',
        };
      } else {
        opts = { message: options };
      }
    } else {
      opts = options;
    }
    return new Promise<void>((resolve) => {
      setDialog({
        type: 'alert',
        title: opts.title || 'Notification',
        message: opts.message,
        confirmText: opts.confirmText || 'Close',
        alertType: opts.type || 'info',
        resolve,
      });
    });
  }, []);

  const handleClose = (value: boolean) => {
    if (!dialog) return;
    setAnimate(false);
    setTimeout(() => {
      dialog.resolve(value);
      setDialog(null);
    }, 150);
  };

  const getIcon = () => {
    if (!dialog) return null;
    if (dialog.type === 'confirm') {
      if (dialog.isDanger) {
        return (
          <div className="w-10 h-10 rounded-full flex items-center justify-center bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] shrink-0">
            <AlertTriangle size={18} />
          </div>
        );
      }
      return (
        <div className="w-10 h-10 rounded-full flex items-center justify-center bg-[#FFF4ED] border border-[#F6821F]/30 text-[#F6821F] shrink-0">
          <HelpCircle size={18} />
        </div>
      );
    }
    switch (dialog.alertType) {
      case 'success':
        return (
          <div className="w-10 h-10 rounded-full flex items-center justify-center bg-[#F0FDF4] border border-[#BBF7D0] text-[#16A34A] shrink-0">
            <CheckCircle2 size={18} />
          </div>
        );
      case 'warning':
        return (
          <div className="w-10 h-10 rounded-full flex items-center justify-center bg-[#FFFBEB] border border-[#FDE68A] text-[#D97706] shrink-0">
            <AlertTriangle size={18} />
          </div>
        );
      case 'error':
        return (
          <div className="w-10 h-10 rounded-full flex items-center justify-center bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] shrink-0">
            <AlertTriangle size={18} />
          </div>
        );
      default:
        return (
          <div className="w-10 h-10 rounded-full flex items-center justify-center bg-[#EFF6FF] border border-[#BFDBFE] text-[#0051C3] shrink-0">
            <Info size={18} />
          </div>
        );
    }
  };

  return (
    <CustomDialogContext.Provider value={{ confirm, alert }}>
      {children}

      {dialog && (
        <div
          onClick={() => handleClose(false)}
          className={`fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] transition-opacity duration-150 ${
            animate ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`bg-white border border-[#E2E5E9] rounded-xl p-6 max-w-md w-full shadow-2xl space-y-5 text-left transition-all duration-150 transform ${
              animate ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
            }`}
          >
            <div className="flex items-start gap-3.5">
              {getIcon()}
              <div className="flex-1 space-y-1 min-w-0">
                <h3 className="text-sm font-semibold text-[#1D1F20] leading-snug">
                  {dialog.title}
                </h3>
                <p className="text-[13px] text-[#4A5568] leading-relaxed whitespace-pre-wrap">
                  {dialog.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleClose(false)}
                className="text-[#6B7280] hover:text-[#1D1F20] transition-colors p-1 rounded-md hover:bg-[#F7F8FA]"
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E5E9]">
              {dialog.type === 'confirm' && (
                <button
                  type="button"
                  onClick={() => handleClose(false)}
                  className="cf-btn-secondary"
                >
                  {dialog.cancelText}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleClose(true)}
                className={
                  dialog.isDanger
                    ? 'cf-btn bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold'
                    : 'cf-btn-primary'
                }
              >
                {dialog.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </CustomDialogContext.Provider>
  );
}
