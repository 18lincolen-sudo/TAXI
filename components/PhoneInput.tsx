import React, { useState, useEffect } from 'react';
import { Phone, CheckCircle, XCircle } from 'lucide-react';
import { normalizePhone, isValidPhone } from '../utils/phone';

interface PhoneInputProps {
    value: string;
    onChange: (value: string) => void;
    onValidChange?: (isValid: boolean) => void;
    label?: string;
    placeholder?: string;
    required?: boolean;
    className?: string;
    error?: string;
}

export const PhoneInput: React.FC<PhoneInputProps> = ({
    value,
    onChange,
    onValidChange,
    label = 'טלפון נייד',
    placeholder = '050-1234567',
    required = false,
    className = "",
    error
}) => {
    // Internal state to handle user typing before normalization
    const [displayValue, setDisplayValue] = useState(value);
    const [isFocused, setIsFocused] = useState(false);

    useEffect(() => {
        // Sync external value changes (e.g. from normalization elsewhere or initial load)
        if (!isFocused && value !== normalizePhone(displayValue)) {
            setDisplayValue(value);
        }
    }, [value, isFocused, displayValue]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setDisplayValue(val);
        // Only propagate if it looks somewhat valid or user is clearing it
        // We defer full normalization to blur for better UX
        onChange(val);

        if (onValidChange) {
            onValidChange(isValidPhone(val));
        }
    };

    const handleBlur = () => {
        setIsFocused(false);
        const normalized = normalizePhone(displayValue);
        // Update display to look clean
        if (normalized) {
            setDisplayValue(normalized);
            onChange(normalized); // Propagate normalized value up
        }
    };

    const isValid = isValidPhone(displayValue);
    const showValidation = displayValue.length >= 10;

    return (
        <div className={className}>
            {label && <label className="block text-sm font-bold text-gray-700 mb-1">{label}</label>}
            <div className="relative">
                <div className="absolute top-3 right-3 text-gray-400 pointer-events-none">
                    <Phone className="w-5 h-5" />
                </div>
                <input
                    type="tel"
                    required={required}
                    value={displayValue}
                    onChange={handleChange}
                    onFocus={() => setIsFocused(true)}
                    onBlur={handleBlur}
                    placeholder={placeholder}
                    dir="ltr"
                    className={`nav-input w-full pr-10 pl-10 py-3 border rounded-xl outline-none transition-all text-right ${error
                            ? 'border-red-300 focus:ring-2 focus:ring-red-200 bg-red-50'
                            : 'border-slate-200 focus:border-yellow-400 focus:ring-2 focus:ring-yellow-100 bg-white'
                        }`}
                />

                {/* Validation Icon (Left side in RTL) */}
                {showValidation && (
                    <div className="absolute top-3 left-3 pointer-events-none transition-opacity duration-300">
                        {isValid ? (
                            <CheckCircle className="w-5 h-5 text-green-500" />
                        ) : (
                            <XCircle className="w-5 h-5 text-red-500" />
                        )}
                    </div>
                )}
            </div>
            {error && <p className="text-red-500 text-xs mt-1 font-medium">{error}</p>}
        </div>
    );
};
