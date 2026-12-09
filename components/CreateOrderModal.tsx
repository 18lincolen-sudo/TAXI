import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MessageSquare, Save, Send, X, Loader2, Calculator, Check } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Checkbox } from './ui/Checkbox';
import { CityAutocomplete } from './CityAutocomplete';
import { StreetAutocomplete } from './StreetAutocomplete';
import { Toast } from './Toast';
import { createOrder, calculatePrice } from '../services/adminApi';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { normalizePhone } from '../utils/phone';
import { BUILDING_NUMBER_PATTERN, formatAddressWithBuildingNumber } from '../utils/address';

const LiveMap = React.lazy(() => import('./LiveMap').then(m => ({ default: m.LiveMap })));

const createOrderSchema = z.object({
    customerName: z.string().min(1, 'חובה להזין שם לקוח'),
    customerPhone: z.string().min(9, 'חובה להזין טלפון').regex(/^05\d-?[\d]{7}$/, 'מספר חייב להתחיל ב-05 (9-12 ספרות)'),
    pickupAddress: z.string().min(1, 'חובה לבחור עיר איסוף'),
    pickupExactAddress: z.string().optional(),
    pickupBuildingNumber: z.string().trim().max(12, 'מספר הבניין ארוך מדי').regex(BUILDING_NUMBER_PATTERN, 'מספר בניין לא תקין').default(''),
    pickupNotes: z.string().optional(),
    pickupLat: z.number(),
    pickupLng: z.number(),
    destinationAddress: z.string().min(1, 'חובה לבחור עיר יעד'),
    destinationExactAddress: z.string().optional(),
    destinationBuildingNumber: z.string().trim().max(12, 'מספר הבניין ארוך מדי').regex(BUILDING_NUMBER_PATTERN, 'מספר בניין לא תקין').default(''),
    destinationNotes: z.string().optional(),
    destLat: z.number(),
    destLng: z.number(),
    pickupDate: z.string(),
    pickupTime: z.string(),
    price: z.number().min(1, 'מחיר חייב להיות גדול מ-0'),
    notes: z.string().optional(),
    passengers: z.string().optional().default('1'),
    luggage: z.string().optional().default('0'),
    flightNumber: z.string().optional(),
    paymentMethod: z.string().optional().default('cash'),
    notificationChannels: z.array(z.string())
});

type CreateOrderForm = z.infer<typeof createOrderSchema>;

interface CreateOrderModalProps {
    onClose: () => void;
    onSuccess: () => void;
    googleMapsApiKey?: string;
}

export const CreateOrderModal: React.FC<CreateOrderModalProps> = ({ onClose, onSuccess, googleMapsApiKey = '' }) => {
    const focusTrapRef = useFocusTrap(true);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'warning' } | null>(null);
    const [isCalculating, setIsCalculating] = useState(false);
    const [notificationStatus, setNotificationStatus] = useState<'idle' | 'sent' | 'delivered' | 'failed'>('idle');
    const [pickupCityCode, setPickupCityCode] = useState('');
    const [destinationCityCode, setDestinationCityCode] = useState('');
    const [pickupCitySelected, setPickupCitySelected] = useState(false);
    const [destinationCitySelected, setDestinationCitySelected] = useState(false);
    const priceRequestId = useRef(0);

    const { register, control, handleSubmit, setValue, watch, formState: { errors, isSubmitting } } = useForm<CreateOrderForm>({
        resolver: zodResolver(createOrderSchema) as any,
        defaultValues: {
            customerName: '',
            customerPhone: '',
            pickupAddress: '',
            pickupExactAddress: '',
            pickupBuildingNumber: '',
            pickupNotes: '',
            pickupLat: 0,
            pickupLng: 0,
            destinationAddress: '',
            destinationExactAddress: '',
            destinationBuildingNumber: '',
            destinationNotes: '',
            destLat: 0,
            destLng: 0,
            pickupDate: (() => {
                const d = new Date(Date.now() + 5 * 60000);
                const offset = d.getTimezoneOffset() * 60000;
                const local = new Date(d.getTime() - offset);
                return local.toISOString().split('T')[0];
            })(),
            pickupTime: new Date(Date.now() + 5 * 60000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }),
            price: 0,
            notes: '',
            passengers: '1',
            luggage: '0',
            flightNumber: '',
            paymentMethod: 'cash',
            notificationChannels: ['whatsapp', 'telegram']
        }
    });

    const invalidatePrice = useCallback(() => {
        priceRequestId.current += 1;
        setIsCalculating(false);
        setValue('price', 0, { shouldDirty: true, shouldValidate: true });
    }, [setValue]);

    const calculatePriceForRoute = useCallback(async (route: {
        pickupAddress: string;
        pickupExactAddress: string;
        destinationAddress: string;
        destinationExactAddress: string;
        pickupLat: number;
        pickupLng: number;
        destLat: number;
        destLng: number;
        pickupDate: string;
        pickupTime: string;
    }) => {
        const requestId = ++priceRequestId.current;
        setIsCalculating(true);
        try {
            const res = await calculatePrice(route);
            if (requestId !== priceRequestId.current) return;

            if (res.ok && res.data && res.data.price) {
                setValue('price', res.data.price, { shouldDirty: true, shouldValidate: true });
                setToast({
                    message: res.data.fallbackWarning || `המחיר המחושב הוא ₪${res.data.price}`,
                    type: res.data.fallbackWarning ? 'warning' : 'success'
                });
            } else {
                setToast({ message: 'חישוב מחיר נכשל: ' + (res.error || 'שגיאה בשרת'), type: 'error' });
            }
        } catch (e) {
            if (requestId !== priceRequestId.current) return;
            console.error("Price calc failed", e);
            setToast({ message: 'שגיאה בתקשורת לחישוב מחיר', type: 'error' });
        } finally {
            if (requestId === priceRequestId.current) setIsCalculating(false);
        }
    }, [setValue]);

    const calculatePriceExplicit = () => {
        const [pickupLat, pickupLng, destLat, destLng, pickupAddr, destAddr, pickupExact, destExact, pickupBuildingNumber, destinationBuildingNumber] = watch(['pickupLat', 'pickupLng', 'destLat', 'destLng', 'pickupAddress', 'destinationAddress', 'pickupExactAddress', 'destinationExactAddress', 'pickupBuildingNumber', 'destinationBuildingNumber']);
        if (!pickupAddr || !destAddr) {
            setToast({ message: 'חובה לבחור עיר איסוף ויעד לפני חישוב', type: 'error' });
            return;
        }
        void calculatePriceForRoute({
            pickupAddress: pickupAddr,
            pickupExactAddress: formatAddressWithBuildingNumber(pickupExact || '', pickupBuildingNumber),
            destinationAddress: destAddr,
            destinationExactAddress: formatAddressWithBuildingNumber(destExact || '', destinationBuildingNumber),
            pickupLat,
            pickupLng,
            destLat,
            destLng,
            pickupDate: watch('pickupDate'),
            pickupTime: watch('pickupTime')
        });
    };

    const watchedPickupAddress = watch('pickupAddress');
    const watchedDestinationAddress = watch('destinationAddress');
    const watchedPickupExactAddress = watch('pickupExactAddress');
    const watchedDestinationExactAddress = watch('destinationExactAddress');
    const watchedPickupBuildingNumber = watch('pickupBuildingNumber');
    const watchedDestinationBuildingNumber = watch('destinationBuildingNumber');
    const watchedPickupLat = watch('pickupLat');
    const watchedPickupLng = watch('pickupLng');
    const watchedDestLat = watch('destLat');
    const watchedDestLng = watch('destLng');
    const watchedPickupDate = watch('pickupDate');
    const watchedPickupTime = watch('pickupTime');
    const watchedCustomerName = watch('customerName');
    const watchedCustomerPhone = watch('customerPhone');
    const hasCompleteOrderForPricing = Boolean(
        pickupCitySelected &&
        destinationCitySelected &&
        watchedCustomerName?.trim() &&
        /^05\d-?[\d]{7}$/.test(watchedCustomerPhone || '') &&
        watchedPickupAddress?.trim() &&
        watchedDestinationAddress?.trim() &&
        watchedPickupDate &&
        watchedPickupTime
    );

    useEffect(() => {
        if (!hasCompleteOrderForPricing) return;

        const timer = window.setTimeout(() => {
            void calculatePriceForRoute({
                pickupAddress: watchedPickupAddress,
                pickupExactAddress: formatAddressWithBuildingNumber(watchedPickupExactAddress || '', watchedPickupBuildingNumber),
                destinationAddress: watchedDestinationAddress,
                destinationExactAddress: formatAddressWithBuildingNumber(watchedDestinationExactAddress || '', watchedDestinationBuildingNumber),
                pickupLat: watchedPickupLat,
                pickupLng: watchedPickupLng,
                destLat: watchedDestLat,
                destLng: watchedDestLng,
                pickupDate: watchedPickupDate,
                pickupTime: watchedPickupTime
            });
        }, 600);

        return () => window.clearTimeout(timer);
    }, [
        pickupCitySelected,
        destinationCitySelected,
        watchedPickupAddress,
        watchedDestinationAddress,
        watchedPickupExactAddress,
        watchedDestinationExactAddress,
        watchedPickupBuildingNumber,
        watchedDestinationBuildingNumber,
        watchedPickupLat,
        watchedPickupLng,
        watchedDestLat,
        watchedDestLng,
        watchedPickupDate,
        watchedPickupTime,
        hasCompleteOrderForPricing,
        calculatePriceForRoute
    ]);

    const onSubmit = async (data: any) => {
        try {
            const normalizedPhone = normalizePhone(data.customerPhone);
            const {
                pickupBuildingNumber,
                destinationBuildingNumber,
                ...orderData
            } = data;
            const res = await createOrder({
                ...orderData,
                pickupExactAddress: formatAddressWithBuildingNumber(data.pickupExactAddress || '', pickupBuildingNumber),
                destinationExactAddress: formatAddressWithBuildingNumber(data.destinationExactAddress || '', destinationBuildingNumber),
                customerPhone: normalizedPhone,
                notificationChannels: data.notificationChannels
            } as any);

            if (res.ok) {
                setNotificationStatus('sent');
                setToast({ message: 'ההזמנה נקלטה. השליחה לנהגים מתבצעת ברקע. 📤', type: 'success' });
                // Close immediately after the canonical save response. The
                // dashboard refresh remains deferred in the background.
                onClose();
                setTimeout(() => {
                    onSuccess();
                }, 300);
            } else {
                setNotificationStatus('failed');
                setToast({ message: 'שגיאה ביצירת הזמנה: ' + res.error, type: 'error' });
            }
        } catch (err) {
            setToast({ message: 'שגיאה: ' + (err as Error).message, type: 'error' });
        }
    };
    return (
        <div className="fixed inset-0 bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center z-[100] p-2 sm:p-4 animate-in fade-in" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div ref={focusTrapRef} className="admin-create-order-modal bg-white text-slate-900 rounded-t-3xl sm:rounded-[2rem] w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[94dvh] sm:max-h-[95vh]">
                <header className="p-8 bg-gradient-to-l from-primary-800 via-primary-700 to-slate-900 text-white border-b border-primary-900/30 flex justify-between items-center relative overflow-hidden">
                    <div className="relative z-10">
                        <h2 id="modal-title" className="text-3xl font-black text-white tracking-tight">הזמנה חדשה</h2>
                        <p className="text-primary-100 font-bold text-sm mt-1">פתיחת הזמנה ושידור לנהגים</p>
                    </div>
                    <button onClick={onClose} className="bg-white/10 hover:bg-white/20 p-3 rounded-2xl text-primary-100 hover:text-white transition-all relative z-10" aria-label="סגור">
                        <X size={24} />
                    </button>
                    {/* Header accent */}
                    <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/10 blur-[100px] -z-0"></div>
                </header>

                <form onSubmit={handleSubmit(onSubmit)} className="admin-create-order-form p-8 overflow-y-auto space-y-10 bg-white">
                    {/* Customer Info Section */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                        <div className="space-y-3">
                            <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest px-1">שם הלקוח</label>
                            <input {...register('customerName')} className="w-full bg-white border border-slate-200 rounded-2xl p-4 text-slate-900 font-bold outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all placeholder:text-slate-500" placeholder="ישראל ישראלי" />
                            {errors.customerName && <p className="text-rose-600 text-[10px] font-black uppercase tracking-wider px-1">{errors.customerName.message}</p>}
                        </div>
                        <div className="space-y-3">
                            <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest px-1">טלפון ליצירת קשר</label>
                            <input {...register('customerPhone')} className="w-full bg-white border border-slate-200 rounded-2xl p-4 text-slate-900 font-mono font-bold outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all placeholder:text-slate-500" type="tel" placeholder="050-000-0000" />
                            {errors.customerPhone && <p className="text-rose-600 text-[10px] font-black uppercase tracking-wider px-1">{errors.customerPhone.message}</p>}
                        </div>
                    </div>

                    {/* Route Selection - Bento Grid Style */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 p-6 surface-card rounded-[2rem] border border-slate-100">
                        <div className="space-y-4">
                            <div className="flex items-center gap-3 mb-2 px-1">
                                <div className="w-2 h-2 bg-emerald-500 rounded-full shadow-[0_0_8px_#10b981]"></div>
                                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">נקודת איסוף</span>
                            </div>
                            <Controller
                                name="pickupAddress"
                                control={control}
                                render={({ field }) => (
                                    <CityAutocomplete
                                        value={field.value || ''}
                                        onChange={(value) => {
                                            field.onChange(value);
                                            invalidatePrice();
                                            setPickupCitySelected(false);
                                            setPickupCityCode('');
                                            setValue('pickupExactAddress', '');
                                            setValue('pickupBuildingNumber', '');
                                            setValue('pickupLat', 0);
                                            setValue('pickupLng', 0);
                                        }}
                                        onSelect={(city: any) => {
                                            const cityName = city.hebrew || city.name || city.english || city;
                                            field.onChange(cityName);
                                            setPickupCitySelected(true);
                                            invalidatePrice();
                                            setPickupCityCode(String(city.cityCode || ''));
                                            setValue('pickupExactAddress', '');
                                            setValue('pickupBuildingNumber', '');
                                            setValue('pickupLat', 0);
                                            setValue('pickupLng', 0);
                                            if (city.lat && city.lng) {
                                                setValue('pickupLat', city.lat);
                                                setValue('pickupLng', city.lng);
                                            }
                                        }}
                                        searchType="city"
                                        includeStreetDataset
                                        placeholder="עיר איסוף..."
                                    />
                                )}
                            />
                            <Controller
                                name="pickupExactAddress"
                                control={control}
                                render={({ field }) => (
                                    <StreetAutocomplete
                                        cityCode={pickupCityCode}
                                        cityName={watch('pickupAddress') || ''}
                                        apiKey={googleMapsApiKey}
                                        value={field.value || ''}
                                        onChange={(value) => {
                                            field.onChange(value);
                                            invalidatePrice();
                                            setValue('pickupBuildingNumber', '');
                                            setValue('pickupLat', 0);
                                            setValue('pickupLng', 0);
                                        }}
                                        onSelect={(place) => {
                                            field.onChange(place.address);
                                            setValue('pickupBuildingNumber', place.buildingNumber || '');
                                            invalidatePrice();
                                            if (place.lat !== undefined && place.lng !== undefined) {
                                                setValue('pickupLat', place.lat);
                                                setValue('pickupLng', place.lng);
                                            }
                                        }}
                                        placeholder="הקלד שם רחוב..."
                                    />
                                )}
                            />
                            <div>
                                <label htmlFor="pickupBuildingNumber" className="mb-1 block text-xs font-bold text-slate-600">מספר בניין</label>
                                <input
                                    id="pickupBuildingNumber"
                                    {...register('pickupBuildingNumber')}
                                    type="text"
                                    inputMode="text"
                                    autoComplete="address-line2"
                                    maxLength={12}
                                    placeholder="למשל 12 או 12א"
                                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-right text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                                />
                                {errors.pickupBuildingNumber && <p className="mt-1 text-xs font-bold text-rose-600">{errors.pickupBuildingNumber.message}</p>}
                            </div>
                        </div>

                        <div className="space-y-4">
                            <div className="flex items-center gap-3 mb-2 px-1">
                                <div className="w-2 h-2 bg-rose-500 rounded-full shadow-[0_0_8px_#f43f5e]"></div>
                                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">יעד נסיעה</span>
                            </div>
                            <Controller
                                name="destinationAddress"
                                control={control}
                                render={({ field }) => (
                                    <CityAutocomplete
                                        value={field.value || ''}
                                        onChange={(value) => {
                                            field.onChange(value);
                                            invalidatePrice();
                                            setDestinationCitySelected(false);
                                            setDestinationCityCode('');
                                            setValue('destinationExactAddress', '');
                                            setValue('destinationBuildingNumber', '');
                                            setValue('destLat', 0);
                                            setValue('destLng', 0);
                                        }}
                                        onSelect={(city: any) => {
                                            const cityName = city.hebrew || city.name || city.english || city;
                                            field.onChange(cityName);
                                            setDestinationCitySelected(true);
                                            invalidatePrice();
                                            setDestinationCityCode(String(city.cityCode || ''));
                                            setValue('destinationExactAddress', '');
                                            setValue('destinationBuildingNumber', '');
                                            setValue('destLat', 0);
                                            setValue('destLng', 0);
                                            if (city.lat && city.lng) {
                                                setValue('destLat', city.lat);
                                                setValue('destLng', city.lng);
                                            }
                                        }}
                                        searchType="city"
                                        includeStreetDataset
                                        placeholder="עיר יעד..."
                                    />
                                )}
                            />
                            <Controller
                                name="destinationExactAddress"
                                control={control}
                                render={({ field }) => (
                                    <StreetAutocomplete
                                        cityCode={destinationCityCode}
                                        cityName={watch('destinationAddress') || ''}
                                        apiKey={googleMapsApiKey}
                                        value={field.value || ''}
                                        onChange={(value) => {
                                            field.onChange(value);
                                            invalidatePrice();
                                            setValue('destinationBuildingNumber', '');
                                            setValue('destLat', 0);
                                            setValue('destLng', 0);
                                        }}
                                        onSelect={(place) => {
                                            field.onChange(place.address);
                                            setValue('destinationBuildingNumber', place.buildingNumber || '');
                                            invalidatePrice();
                                            if (place.lat !== undefined && place.lng !== undefined) {
                                                setValue('destLat', place.lat);
                                                setValue('destLng', place.lng);
                                            }
                                        }}
                                        placeholder="הקלד שם רחוב..."
                                    />
                                )}
                            />
                            <div>
                                <label htmlFor="destinationBuildingNumber" className="mb-1 block text-xs font-bold text-slate-600">מספר בניין</label>
                                <input
                                    id="destinationBuildingNumber"
                                    {...register('destinationBuildingNumber')}
                                    type="text"
                                    inputMode="text"
                                    autoComplete="address-line2"
                                    maxLength={12}
                                    placeholder="למשל 12 או 12א"
                                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-right text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                                />
                                {errors.destinationBuildingNumber && <p className="mt-1 text-xs font-bold text-rose-600">{errors.destinationBuildingNumber.message}</p>}
                            </div>
                        </div>
                    </div>

                    {Number(watch('pickupLat')) && Number(watch('pickupLng')) && Number(watch('destLat')) && Number(watch('destLng')) && (
                        <div className="h-56 rounded-[1.5rem] overflow-hidden border border-slate-200 shadow-inner">
                            <React.Suspense fallback={<div className="h-full flex items-center justify-center bg-slate-100 text-slate-500 text-sm font-bold">טוען תצוגת מפה…</div>}>
                                <LiveMap
                                    pickup={{ lat: Number(watch('pickupLat')), lng: Number(watch('pickupLng')), address: `${formatAddressWithBuildingNumber(watch('pickupExactAddress') || '', watch('pickupBuildingNumber'))}, ${watch('pickupAddress')}` }}
                                    destination={{ lat: Number(watch('destLat')), lng: Number(watch('destLng')), address: `${formatAddressWithBuildingNumber(watch('destinationExactAddress') || '', watch('destinationBuildingNumber'))}, ${watch('destinationAddress')}` }}
                                />
                            </React.Suspense>
                        </div>
                    )}

                    {/* Logistics & Pricing */}
                    <div className="space-y-6">
                        {/* Date & Time Row */}
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest px-1">תאריך איסוף</label>
                                <input 
                                    {...register('pickupDate', { onChange: invalidatePrice })}
                                    type="date" 
                                    className="w-full bg-white border border-slate-200 rounded-xl p-3 text-slate-900 font-bold outline-none focus:ring-2 focus:ring-primary/20 transition-all cursor-pointer" 
                                    style={{ backgroundColor: '#ffffff', color: '#1e293b' }}
                                />
                            </div>
                            <div className="space-y-2">
                                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest px-1">שעת איסוף</label>
                                <input 
                                    {...register('pickupTime', { onChange: invalidatePrice })}
                                    type="time" 
                                    className="w-full bg-white border border-slate-200 rounded-xl p-3 text-slate-900 font-bold outline-none focus:ring-2 focus:ring-primary/20 transition-all cursor-pointer" 
                                    style={{ backgroundColor: '#ffffff', color: '#1e293b' }}
                                />
                            </div>
                        </div>

                        {/* Price Card — full width */}
                        <div className="p-5 rounded-2xl border border-indigo-100 bg-indigo-50/30 space-y-4">
                            <div className="flex items-center justify-between">
                                <label className="text-[10px] font-black text-indigo-600 uppercase tracking-[0.2em]">תעריף משוער (₪)</label>
                                {watch('price') > 0 && !isCalculating && (
                                    <span className="text-[9px] font-black uppercase tracking-widest bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">
                                        ✓ מחושב
                                    </span>
                                )}
                            </div>

                            {/* Input row */}
                            <div className="flex items-center gap-3">
                                <input
                                    {...register('price', {
                                        valueAsNumber: true,
                                        onChange: () => {
                                            priceRequestId.current += 1;
                                            setIsCalculating(false);
                                        }
                                    })}
                                    value={watch('price') || ''}
                                    type="number"
                                    min="0"
                                    className="flex-1 min-w-0 bg-white border border-indigo-200 rounded-xl px-4 py-3 text-slate-900 font-black text-2xl outline-none focus:ring-2 focus:ring-indigo-400/40 focus:border-indigo-400 transition-all placeholder:text-slate-500 disabled:opacity-60"
                                    placeholder="0"
                                    disabled={isCalculating}
                                    style={{ backgroundColor: '#ffffff', color: '#1e293b' }}
                                />
                                <span className="text-2xl font-black text-indigo-500 select-none shrink-0">₪</span>
                            </div>

                            {/* Calculate button — full width below input */}
                            <button
                                type="button"
                                id="btn-calculate-price"
                                onClick={calculatePriceExplicit}
                                disabled={isCalculating}
                                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-bold text-sm transition-all
                                    bg-indigo-600 hover:bg-indigo-700 active:scale-[0.97] text-white shadow-md shadow-indigo-200
                                    disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
                            >
                                {isCalculating ? (
                                    <>
                                        <Loader2 size={16} className="animate-spin shrink-0" />
                                        <span>מחשב לפי מרחק...</span>
                                    </>
                                ) : (
                                    <>
                                        <Calculator size={16} className="shrink-0" />
                                        <span>חשב מחדש</span>
                                    </>
                                )}
                            </button>

                            {/* Validation error */}
                            {errors.price && (
                                <p className="text-rose-500 text-[10px] font-black uppercase tracking-wider px-1 mt-1">
                                    {errors.price.message}
                                </p>
                            )}

                            {/* Helper text */}
                            <p className="text-[9px] text-slate-400 font-semibold px-1">
                                המחיר מתעדכן אוטומטית לאחר מילוי פרטי הלקוח, המסלול והמועד. ניתן לחשב מחדש ידנית.
                            </p>
                        </div>
                    </div>


                    {/* Notes Field */}
                    <div>
                        <label className="block text-sm font-bold text-slate-700 mb-1.5">הערות לנהג (יופיעו בהודעה)</label>
                        <textarea
                            {...register('notes')}
                            className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-yellow-400 outline-none h-20 text-sm"
                            placeholder="דגשים מיוחדים לנסיעה..."
                        />
                    </div>

                    {/* Additional Options HUD */}
                    <div className="p-8 surface-card rounded-[2.5rem] border border-slate-100 space-y-8">
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6">
                            <div className="space-y-2">
                                <label className="text-[9px] font-black text-slate-500 uppercase tracking-widest px-1">נוסעים</label>
                                <input {...register('passengers')} type="number" min="1" max="8" className="w-full bg-white border border-slate-200 rounded-xl p-3 text-slate-900 font-bold text-sm outline-none focus:ring-1 focus:ring-primary/20" />
                            </div>
                            <div className="space-y-2">
                                <label className="text-[9px] font-black text-slate-500 uppercase tracking-widest px-1">מזוודות</label>
                                <input {...register('luggage')} type="number" min="0" max="10" className="w-full bg-white border border-slate-200 rounded-xl p-3 text-slate-900 font-bold text-sm outline-none focus:ring-1 focus:ring-primary/20" />
                            </div>
                            <div className="space-y-2">
                                <label className="text-[9px] font-black text-slate-500 uppercase tracking-widest px-1">טיסה</label>
                                <input {...register('flightNumber')} type="text" className="w-full bg-white border border-slate-200 rounded-xl p-3 text-slate-900 font-bold text-sm outline-none focus:ring-1 focus:ring-primary/20 uppercase placeholder:text-slate-400" placeholder="LY123" />
                            </div>
                            <div className="space-y-2">
                                <label className="text-[9px] font-black text-slate-500 uppercase tracking-widest px-1">תשלום</label>
                                <select {...register('paymentMethod')} className="w-full bg-white border border-slate-200 rounded-xl p-3 text-slate-900 font-bold text-sm outline-none focus:ring-1 focus:ring-primary/20 cursor-pointer appearance-none">
                                    <option value="cash">מזומן (Cash)</option>
                                    <option value="credit">אשראי (Card)</option>
                                    <option value="bit">ביט (Bit)</option>
                                </select>
                            </div>
                        </div>

                        <div className="space-y-3">
                            <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest px-1">הערות תפעוליות</label>
                            <textarea {...register('pickupNotes')} className="w-full bg-white border border-slate-200 rounded-2xl p-4 text-slate-900 text-sm h-24 outline-none focus:ring-2 focus:ring-primary/20 resize-none transition-all" placeholder="הערות חשובות לנהג..." />
                        </div>

                        {/* Channels Selection */}
                        <div className="pt-4 border-t border-slate-100">
                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-4">שידור מבצעי</label>
                            <Controller
                                name="notificationChannels"
                                control={control}
                                render={({ field }) => (
                                    <div className="flex gap-8">
                                        <Checkbox
                                            checked={field.value.includes('whatsapp')}
                                            onChange={(checked) => {
                                                const newValue = checked
                                                    ? [...field.value, 'whatsapp']
                                                    : field.value.filter(c => c !== 'whatsapp');
                                                field.onChange(newValue);
                                            }}
                                            label="WhatsApp"
                                            icon={<MessageSquare size={16} />}
                                            color="emerald"
                                            size="md"
                                        />
                                        <Checkbox
                                            checked={field.value.includes('telegram')}
                                            onChange={(checked) => {
                                                const newValue = checked
                                                    ? [...field.value, 'telegram']
                                                    : field.value.filter(c => c !== 'telegram');
                                                field.onChange(newValue);
                                            }}
                                            label="Telegram"
                                            icon={<Send size={16} />}
                                            color="indigo"
                                            size="md"
                                        />
                                    </div>
                                )}
                            />
                        </div>
                    </div>

                    <div className="pt-10 flex justify-end gap-5 items-center">
                        <button type="button" onClick={onClose} className="px-8 py-4 text-slate-600 font-black uppercase text-xs tracking-widest hover:text-slate-900 transition-colors">ביטול</button>
                        <button
                            type="submit"
                            disabled={isSubmitting || isCalculating}
                            className="btn-accent px-12 py-4 rounded-2xl font-black text-lg tracking-tight transition-all flex items-center gap-3 disabled:opacity-50 disabled:scale-95"
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 size={24} className="animate-spin" />
                                    <span>מעבד...</span>
                                </>
                            ) : (
                                <>
                                    <Save size={24} />
                                    <span>שדר הזמנה</span>
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
        </div>
    );
};
