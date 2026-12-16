import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle, Loader2 } from 'lucide-react';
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

    const outerQueryParams = new URLSearchParams(window.location.search);
    const hashQuery = window.location.hash.includes('?')
      ? window.location.hash.slice(window.location.hash.indexOf('?') + 1).split('#', 1)[0]
      : '';
    const hashQueryParams = new URLSearchParams(hashQuery);
    const getLinkParam = (key: string) =>
      searchParams.get(key) || outerQueryParams.get(key) || hashQueryParams.get(key) || '';
    const sessionId = getLinkParam('sessionId');
    const token = getLinkParam('token');
    if (!sessionId || !token) {
      setError('קישור ההתחברות חסר או אינו תקין. חזרו למסך ההתחברות והתחילו בקשת אימות חדשה.');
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
          description={<p>האימות הושלם. חזור ללשונית TAXIPRO שבה התחלת את התהליך; ההרשמה או הכניסה ימשיכו שם אוטומטית. אין לשלוח בקשת אימות נוספת.</p>}
        />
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
