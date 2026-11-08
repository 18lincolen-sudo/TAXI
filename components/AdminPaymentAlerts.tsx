import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle, CreditCard, X } from 'lucide-react';
import { isDbReady, isFirebaseSessionAuthenticated } from '../firebase-config';
import { listenToActiveOrders } from '../services/firebase';
import { Order } from '../types';

interface PaymentAlert {
  id: string;
  orderId: string;
  driverName: string;
  amount: number | null;
}

const isWaitingForPaymentApproval = (order: Order): boolean => (
  [order.status, order.paymentCompleted, order.paymentStatus]
    .some(value => String(value || '').trim().toLowerCase().replace(/[\s-]+/g, '_') === 'waiting_approval')
  || order.paymentReported === true
  || String(order.paymentReported || '').toLowerCase() === 'true'
);

const playPaymentAlertTone = async (unlockedContext?: AudioContext): Promise<void> => {
  if (!unlockedContext && !window.AudioContext) {
    console.warn('[AdminPaymentAlerts] Audio alerts are not supported by this browser.');
    return;
  }

  let audioContext = unlockedContext;
  let ownsAudioContext = false;
  try {
    if (!audioContext) {
      audioContext = new window.AudioContext();
      ownsAudioContext = true;
    }
    if (audioContext.state === 'suspended') await audioContext.resume();
  } catch (error) {
    console.warn('[AdminPaymentAlerts] Could not start the payment alert sound:', error);
    return;
  }
  if (!audioContext) {
    console.warn('[AdminPaymentAlerts] Could not initialize the payment alert sound.');
    return;
  }

  try {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(740, audioContext.currentTime);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, audioContext.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.42);
    oscillator.onended = () => {
      if (ownsAudioContext) {
        void audioContext.close().catch(error => {
          console.warn('[AdminPaymentAlerts] Could not release the alert audio context:', error);
        });
      }
    };
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.43);
  } catch (error) {
    console.warn('[AdminPaymentAlerts] Could not play the payment alert sound:', error);
    if (ownsAudioContext) {
      void audioContext.close().catch(closeError => {
        console.warn('[AdminPaymentAlerts] Could not release the alert audio context:', closeError);
      });
    }
  }
};

export const AdminPaymentAlerts: React.FC<{ enabled: boolean }> = ({ enabled }) => {
  const [alerts, setAlerts] = useState<PaymentAlert[]>([]);
  const seenOrders = useRef<Map<string, boolean>>(new Map());
  const hasInitialSnapshot = useRef(false);
  const notificationSequence = useRef(0);
  const acknowledgeButtonRef = useRef<HTMLButtonElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    const unlockAudio = () => {
      if (!window.AudioContext) return;
      try {
        if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
          audioContextRef.current = new window.AudioContext();
        }
        if (audioContextRef.current.state === 'suspended') {
          void audioContextRef.current.resume().catch(error => {
            console.warn('[AdminPaymentAlerts] Could not unlock payment alert sound:', error);
          });
        }
      } catch (error) {
        console.warn('[AdminPaymentAlerts] Could not initialize payment alert sound:', error);
      }
    };

    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);

    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      const audioContext = audioContextRef.current;
      audioContextRef.current = null;
      if (audioContext && audioContext.state !== 'closed') {
        void audioContext.close().catch(error => {
          console.warn('[AdminPaymentAlerts] Could not close the payment alert audio context:', error);
        });
      }
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      setAlerts([]);
      return;
    }

    let unsubscribe: (() => void) | undefined;
    let active = true;

    const connect = () => {
      if (!active || unsubscribe || !isDbReady() || !isFirebaseSessionAuthenticated()) return;

      unsubscribe = listenToActiveOrders(orders => {
        if (!active) return;

        const nextOrders = new Map<string, Order>();
        orders.forEach(order => {
          const id = String(order.orderId || '').trim().toLowerCase();
          if (id) nextOrders.set(id, order);
        });

        if (!hasInitialSnapshot.current) {
          nextOrders.forEach((order, id) => seenOrders.current.set(id, isWaitingForPaymentApproval(order)));
          hasInitialSnapshot.current = true;
          return;
        }

        const incomingAlerts: PaymentAlert[] = [];
        nextOrders.forEach((order, id) => {
          const waiting = isWaitingForPaymentApproval(order);
          const wasWaiting = seenOrders.current.get(id) === true;
          if (waiting && !wasWaiting) {
            notificationSequence.current += 1;
            incomingAlerts.push({
              id: `${id}-${notificationSequence.current}`,
              orderId: order.orderId,
              driverName: order.driverName || order.driver?.name || 'נהג לא מזוהה',
              amount: order.commission !== undefined
                && order.commission !== null
                && Number.isFinite(Number(order.commission))
                ? Number(order.commission)
                : null
            });
          }
          seenOrders.current.set(id, waiting);
        });

        if (incomingAlerts.length) {
          setAlerts(current => [...current, ...incomingAlerts]);
          void playPaymentAlertTone(audioContextRef.current || undefined);
        }
      });
    };

    const handleFirebaseBootstrapComplete = () => {
      connect();
    };

    window.addEventListener('admin-firebase-bootstrap-complete', handleFirebaseBootstrapComplete);
    if (isFirebaseSessionAuthenticated()) connect();

    return () => {
      active = false;
      window.removeEventListener('admin-firebase-bootstrap-complete', handleFirebaseBootstrapComplete);
      if (unsubscribe) unsubscribe();
      seenOrders.current.clear();
      hasInitialSnapshot.current = false;
    };
  }, [enabled]);

  const activeAlert = alerts[0];
  useEffect(() => {
    if (!activeAlert) return;

    acknowledgeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAlerts(current => current.slice(1));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeAlert?.id]);

  if (!activeAlert) return null;

  const dismissActiveAlert = () => setAlerts(current => current.slice(1));
  const formattedAmount = activeAlert.amount === null
    ? 'סכום לא זמין'
    : `₪${Math.round(activeAlert.amount).toLocaleString('he-IL')}`;

  return (
    <div className="admin-payment-alert-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget) dismissActiveAlert();
    }}>
      <section
        aria-labelledby="admin-payment-alert-title"
        aria-modal="true"
        className="admin-payment-alert"
        role="alertdialog"
        dir="rtl"
      >
        <button
          aria-label="סגירת התראת תשלום"
          className="admin-payment-alert-close"
          onClick={dismissActiveAlert}
          type="button"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <div className="admin-payment-alert-icon" aria-hidden="true">
          <CreditCard size={26} />
        </div>
        <h2 id="admin-payment-alert-title">דיווח תשלום חדש</h2>
        <p>נהג דיווח על תשלום עמלה שממתין לבדיקה ואישור.</p>
        <dl className="admin-payment-alert-details">
          <div>
            <dt>נהג</dt>
            <dd>{activeAlert.driverName}</dd>
          </div>
          <div>
            <dt>סכום עמלה</dt>
            <dd className="admin-payment-alert-amount">{formattedAmount}</dd>
          </div>
          <div>
            <dt>מספר הזמנה</dt>
            <dd>{activeAlert.orderId}</dd>
          </div>
        </dl>
        <button
          ref={acknowledgeButtonRef}
          className="admin-payment-alert-acknowledge"
          onClick={dismissActiveAlert}
          type="button"
        >
          <CheckCircle size={18} aria-hidden="true" />
          הבנתי
        </button>
        {alerts.length > 1 && <span className="admin-payment-alert-queue">עוד {alerts.length - 1} דיווחים ממתינים</span>}
      </section>
    </div>
  );
};
