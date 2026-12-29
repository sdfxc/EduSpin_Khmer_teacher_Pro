import React, { useState, useEffect, useRef } from 'react';
import { X, GraduationCap, Check, Loader2, Trash2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

interface ClassModalProps {
  isOpen: boolean;
  mode: 'add' | 'rename';
  currentName?: string;
  onClose: () => void;
  onSave: (name: string) => Promise<void> | void;
  onDelete?: () => void;
}

export const ClassModal: React.FC<ClassModalProps> = ({
  isOpen,
  mode,
  currentName = '',
  onClose,
  onSave,
  onDelete,
}) => {
  const { language, t } = useLanguage();
  const [className, setClassName] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setClassName(mode === 'rename' ? currentName : '');
      setError('');
      setIsSubmitting(false);
      setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.select();
        }
      }, 50);
    }
  }, [isOpen, mode, currentName]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmed = className.trim();
    if (!trimmed) {
      setError(language === 'km' ? 'សូមបញ្ចូលឈ្មោះថ្នាក់រៀន!' : 'Please enter a class name!');
      return;
    }
    if (mode === 'rename' && trimmed === currentName.trim()) {
      onClose();
      return;
    }

    try {
      setIsSubmitting(true);
      await onSave(trimmed);
      onClose();
    } catch (err) {
      console.error('Failed to save class:', err);
      setError(language === 'km' ? 'មានបញ្ហាក្នុងការរក្សាទុក។ សូមព្យាយាមម្ដងទៀត!' : 'Failed to save. Please try again!');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div 
        className="w-full max-w-md max-h-[90vh] max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-100 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 dark:bg-indigo-400/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 truncate">
                {mode === 'rename' 
                  ? (language === 'km' ? 'កែប្រែ ឬលុបថ្នាក់រៀន' : 'Edit or Delete Class')
                  : (language === 'km' ? 'បង្កើតថ្នាក់រៀនថ្មី' : 'Create New Class')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {mode === 'rename' 
                  ? (language === 'km' ? 'ផ្លាស់ប្ដូរឈ្មោះ ឬលុបថ្នាក់នេះចេញពីប្រព័ន្ធ' : 'Rename or delete this classroom')
                  : (language === 'km' ? 'បញ្ចូលឈ្មោះថ្នាក់រៀនដើម្បីចាប់ផ្ដើម' : 'Enter class name to get started')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              {language === 'km' ? 'ឈ្មោះថ្នាក់រៀន' : 'Class Name'} <span className="text-red-500">*</span>
            </label>
            <input
              ref={inputRef}
              type="text"
              value={className}
              disabled={isSubmitting}
              onChange={(e) => {
                setClassName(e.target.value);
                if (error) setError('');
              }}
              placeholder={language === 'km' ? 'ឧទាហរណ៍៖ ថ្នាក់ទី៨ក១, ថ្នាក់ទី៧ក...' : 'e.g., Grade 8A, Grade 7B...'}
              className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 transition-all focus:outline-none focus:ring-2 disabled:opacity-60 ${
                error
                  ? 'border-red-400 focus:ring-red-400/20 focus:border-red-500'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500/20 focus:border-indigo-500'
              }`}
            />
            {error && <p className="text-xs text-red-500 mt-1.5 font-medium">{error}</p>}
          </div>

          <div className="flex items-center justify-between gap-2.5 pt-2">
            {mode === 'rename' && onDelete ? (
              <button
                type="button"
                onClick={onDelete}
                disabled={isSubmitting}
                className="px-3.5 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50 active:scale-95"
                title={language === 'km' ? 'លុបថ្នាក់នេះចោល' : 'Delete this class'}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{language === 'km' ? 'លុបថ្នាក់នេះ' : 'Delete Class'}</span>
              </button>
            ) : <div />}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors disabled:opacity-50"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 rounded-xl shadow-xs flex items-center gap-1.5 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{language === 'km' ? 'កំពុងរក្សាទុក...' : 'Saving...'}</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>{mode === 'rename' ? t('save') : (language === 'km' ? 'បង្កើតថ្នាក់' : 'Create Class')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
