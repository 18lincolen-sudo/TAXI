import React, { useState } from 'react';
import { Calculator, Loader2 } from 'lucide-react';
import { calculatePrice } from '../../services/passengerApi';
import { CityAutocomplete } from '../CityAutocomplete';
import './Landing.css';

export const LandingCalculator: React.FC = () => {
    const [pickup, setPickup] = useState('');
    const [destination, setDestination] = useState('');
    const [pickupCoords, setPickupCoords] = useState<{ lat: number, lng: number } | null>(null);
    const [destCoords, setDestCoords] = useState<{ lat: number, lng: number } | null>(null);
    const [price, setPrice] = useState<number | null>(null);
    const [loading, setLoading] = useState(false);

    const handleCalculate = async () => {
        if (!pickup || !destination) return;
        setLoading(true);
        setPrice(null);

        const payload = {
            pickupAddress: pickup,
            destinationAddress: destination,
            pickupLat: pickupCoords?.lat,
            pickupLng: pickupCoords?.lng,
            destLat: destCoords?.lat,
            destLng: destCoords?.lng
        };

        try {
            const res = await calculatePrice(payload);
            if (res.ok && res.data) {
                setPrice(Math.round(res.data.price));
            }
        } catch (e) {
            console.error(e);
        }
        setLoading(false);
    };

    return (
        <div className="landing-container px-4 sm:px-6 lg:px-8 w-full">
            <div className="calc-card max-w-4xl mx-auto w-full p-4 sm:p-6 md:p-8 rounded-3xl shadow-xl border border-slate-200 bg-white/95 backdrop-blur-sm">
                <h2 className="calc-title text-2xl sm:text-3xl md:text-4xl font-black text-slate-900 leading-tight mb-6 sm:mb-8">
                    כמה עולה לנסוע מ... ל...? תגלה תוך 10 שניות
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div className="relative">
                        <CityAutocomplete
                            label="מאיפה?"
                            placeholder="הזינו עיר מוצא"
                            value={pickup}
                            onChange={setPickup}
                            onSelect={(city: any) => {
                                if (city.lat && city.lng) {
                                    setPickupCoords({ lat: city.lat, lng: city.lng });
                                } else {
                                    setPickupCoords(null);
                                }
                            }}
                            required
                            className="w-full"
                        />
                    </div>

                    <div className="relative">
                        <CityAutocomplete
                            label="לאן?"
                            placeholder="הזינו עיר יעד"
                            value={destination}
                            onChange={setDestination}
                            onSelect={(city: any) => {
                                if (city.lat && city.lng) {
                                    setDestCoords({ lat: city.lat, lng: city.lng });
                                } else {
                                    setDestCoords(null);
                                }
                            }}
                            required
                            className="w-full"
                        />
                    </div>

                    <div className="sm:col-span-2">
                        <button
                            className="calc-btn flex items-center justify-center gap-2 w-full min-h-[52px] sm:min-h-[56px] rounded-2xl bg-primary-600 text-white font-bold text-sm sm:text-base md:text-lg shadow-lg hover:bg-primary-700 transition-colors duration-200 disabled:opacity-60 disabled:cursor-not-allowed"
                            onClick={handleCalculate}
                            disabled={loading}
                        >
                            {loading ? <Loader2 className="animate-spin" size={20} /> : <Calculator size={20} />}
                            חשב מחיר
                        </button>
                    </div>
                </div>

                {price !== null && (
                    <div className="calc-result mt-8 rounded-3xl bg-slate-50 border border-slate-200 p-4 md:p-5">
                        <h4 className="text-lg sm:text-xl md:text-2xl text-slate-900 font-bold">
                            המחיר המשוער:
                            <span className="block text-3xl sm:text-4xl md:text-5xl text-yellow-600 font-black mt-2">₪{price}</span>
                        </h4>
                        <p className="text-slate-500 text-xs sm:text-sm mt-3 font-medium">המחיר סופי וכולל הכל (למעט כביש 6)</p>
                    </div>
                )}
            </div>
        </div>
    );
};
