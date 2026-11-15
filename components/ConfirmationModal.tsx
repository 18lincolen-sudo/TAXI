import React, { useEffect, useId, useRef } from 'react';
import { AlertTriangle, CheckCircle, HelpCircle, Loader2 } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';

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

const ICONS = {
    danger: AlertTriangle,
    warning: AlertTriangle,
    info: HelpCircle,
    success: CheckCircle,
};

const ICON_TONE = {
    danger: 'tp-dialog-icon--danger',
    warning: '',
    info: '',
    success: 'tp-dialog-icon--success',
};

const CONFIRM_TONE = {
    danger: 'tp-cta--danger',
    warning: '',
    info: '',
    success: 'tp-cta--go',
};

/**
 * Shared confirmation dialog for all three apps (replaces window.confirm).
 * Escape and the cancel button dismiss it; focus starts on the cancel button
 * so that pressing Enter by reflex never triggers a destructive action.
 */
export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
    isOpen, onClose, onCancel, onConfirm, title, message,
    confirmText = 'אישור', cancelText = 'ביטול',
    type = 'warning', isLoading = false
}) => {
    const titleId = useId();
    const messageId = useId();
    const cancelRef = useRef<HTMLButtonElement>(null);
    const dismiss = onCancel || onClose;
    const focusTrapRef = useFocusTrap(isOpen, isLoading ? undefined : dismiss);

    useEffect(() => {
        if (isOpen) cancelRef.current?.focus();
    }, [isOpen]);

    if (!isOpen) return null;

    const Icon = ICONS[type];

    return (
        <div className="tp-dialog-backdrop">
            <div
                ref={focusTrapRef}
                className="tp-dialog"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={messageId}
            >
                <div className={`tp-dialog-icon ${ICON_TONE[type]}`} aria-hidden="true">
                    <Icon size={30} />
                </div>
                <h3 id={titleId} className="tp-dialog-title">{title}</h3>
                <p id={messageId} className="tp-dialog-message">{message}</p>

                <div className="tp-action-stack">
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={isLoading}
                        className={`tp-cta ${CONFIRM_TONE[type]}`}
                    >
                        {isLoading && <Loader2 size={20} className="animate-spin" aria-hidden="true" />}
                        {confirmText}
                    </button>
                    <button
                        ref={cancelRef}
                        type="button"
                        onClick={dismiss}
                        disabled={isLoading}
                        className="tp-action-secondary"
                    >
                        {cancelText}
                    </button>
                </div>
            </div>
        </div>
    );
};
