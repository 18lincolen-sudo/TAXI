import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle, Loader2, MessageCircle } from 'lucide-react';
import { DriverStatePanel } from '../components/DriverStatePanel';
import {
  clearPendingWhatsAppLogin,
  confirmWhatsAppApprovalLink,
  loadPendingWhatsAppLogin
} from '../services/whatsappLogin';
import { DRIVER_ROUTES } from '../config/routes';

const DRIVER_REGISTRATION_RETURN_KEY = 'taxi_driver_registration_return';

const getDriverReturnDestination = (purpose?: string, phone?: string) => {
  const fallback = purpose === 'registration'
    ? `${DRIVER_ROUTES.register}${phone ? `?phone=${encodeURIComponent(phone)}` : ''}`
    : DRIVER_ROUTES.login;
  try {
    const stored = sessionStorage.getItem(DRIVER_REGISTRATION_RETURN_KEY);
    if (stored && stored.startsWith('/') && !stored.startsWith('//') && !stored.includes('\\')) {
      return stored;
    }
  } catch {
    return fallback;
  }
  return fallback;
};

export const DriverWhatsAppApproval: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const started = useRef(false);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const sessionId = searchParams.get('sessionId') || '';
    const token = searchParams.get('token') || '';
    if (!sessionId || !token) {
      setError('קישור האימות חסר או אינו תקין. התחילו בקשת אימות חדשה.');
      setStatus('error');
      return;
    }

    navigate(DRIVER_ROUTES.verifyWhatsApp, { replace: true });
    void confirmWhatsAppApprovalLink(sessionId, token)
      .then(() => {
        setStatus('success');
        const pending = loadPendingWhatsAppLogin('driver');
        if (!pending) return;

        const destination = getDriverReturnDestination(pending.purpose, pending.phone);
        try {
          sessionStorage.removeItem(DRIVER_REGISTRATION_RETURN_KEY);
        } catch {
          // The route can still be restored from browser history.
        }
        navigate(destination, { replace: true });
      })
      .catch((confirmationError) => {
        setError(confirmationError instanceof Error
          ? confirmationError.message
          : 'לא ניתן לאשר את מספר הטלפון. בקשו קישור חדש.');
        setStatus('error');
      });
  }, [navigate, searchParams]);

  if (status === 'loading') {
    return (
      <div className="driver-state-page" dir="rtl">
        <DriverStatePanel
          icon={Loader2}
          title="מאשרים את מספר הטלפון"
          tone="loading"
          description={<p>בודקים את קישור האימות החד־פעמי.</p>}
        />
      </div>
    );
  }

  if (status === 'success') {
    return (
      <div className="driver-state-page" dir="rtl">
        <DriverStatePanel
          icon={CheckCircle}
          title="מספר הטלפון אומת"
          tone="success"
          description={<p>אפשר לחזור למסך שבו התחלתם. התהליך ימשיך שם אוטומטית.</p>}
        >
          <button type="button" onClick={() => {
            if (window.history.length > 1) navigate(-1);
            else navigate(DRIVER_ROUTES.login, { replace: true });
          }} className="tp-cta tp-cta--go">
            <MessageCircle size={20} aria-hidden="true" /> חזרה לתהליך
          </button>
        </DriverStatePanel>
      </div>
    );
  }

  return (
    <div className="driver-state-page" dir="rtl">
      <DriverStatePanel
        icon={AlertCircle}
        title="לא ניתן לאמת את המספר"
        tone="danger"
        description={<p>{error}</p>}
      >
        <button type="button" onClick={() => {
          const pending = loadPendingWhatsAppLogin('driver');
          const destination = getDriverReturnDestination(pending?.purpose, pending?.phone);
          clearPendingWhatsAppLogin('driver');
          try {
            sessionStorage.removeItem(DRIVER_REGISTRATION_RETURN_KEY);
          } catch {
            // Nothing to clear.
          }
          navigate(destination);
        }} className="tp-cta">
          חזרה לתהליך
        </button>
      </DriverStatePanel>
    </div>
  );
};
