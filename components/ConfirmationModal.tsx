import React from 'react';
import { AlertTriangle, CheckCircle, Loader2 } from 'lucide-react';

interface ConfirmationModalProps {
    isOpen: boolean;
    onClose?: () => void;
    onCancel?: () => void;
    onConfirm: () => void | Promise<void>;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    type?: 'danger' | 'warning' | 'info' | 'success';
    isLoading?: boolean;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
    isOpen, onClose, onCancel, onConfirm, title, message,
    confirmText = 'אישור', cancelText = 'ביטול',
    type = 'warning', isLoading = false
}) => {
    if (!isOpen) return null;

    const colors = {
        danger: 'admin-confirmation-icon--danger',
        warning: 'admin-confirmation-icon--neutral',
        info: 'admin-confirmation-icon--neutral',
        success: 'admin-confirmation-icon--success'
    };

    const icons = {
        danger: AlertTriangle,
        warning: AlertTriangle,
        info: AlertTriangle,
        success: CheckCircle
    };

    const Icon = icons[type];

    return (
        <div className="fixed inset-0 bg-[#020617]/80 backdrop-blur-md z-[100] flex items-center justify-center p-6 animate-in fade-in duration-300">
            <div className="bg-[#1E293B] rounded-[2.5rem] shadow-[0_40px_100px_rgba(0,0,0,0.6)] w-full max-w-md border border-white/5 overflow-hidden animate-in zoom-in-95 duration-300">
                <div className="p-10 text-center">
                    <div className={`w-20 h-20 rounded-[1.5rem] mx-auto flex items-center justify-center mb-8 ${colors[type]}`}>
                        <Icon size={36} />
                    </div>
                    <h3 className="text-2xl font-black text-white mb-3 tracking-tight">{title}</h3>
                    <p className="text-slate-400 font-medium leading-relaxed px-2">
                        {message}
                    </p>
                </div>

                <div className="p-8 pt-0 flex gap-4">
                    <button
                        onClick={onCancel || onClose}
                        className="admin-action-danger flex-1 py-4 px-6 rounded-2xl bg-white/5 font-black transition-all border border-white/5"
                        disabled={isLoading}
                    >
                        {cancelText}
                    </button>
                    <button
                        onClick={onConfirm}
                        disabled={isLoading}
                        className={`flex-1 py-4 px-6 rounded-2xl font-black transition-all flex items-center justify-center gap-2 ${type === 'danger' ? 'admin-danger-button admin-danger-button--solid' : type === 'success' ? 'admin-confirm-button' : type === 'info' ? 'admin-action-info' : 'admin-neutral-button'}`}
                    >
                        {isLoading && <Loader2 size={18} className="animate-spin" />}
                        {confirmText}
                    </button>
                </div>
            </div>
        </div>
    );
};
