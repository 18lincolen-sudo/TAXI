import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { Driver } from '../../types';

interface DriversState {
    activeDrivers: Driver[];
    isLoading: boolean;
    error: string | null;
}

const initialState: DriversState = {
    activeDrivers: [],
    isLoading: false,
    error: null,
};

const driversSlice = createSlice({
    name: 'drivers',
    initialState,
    reducers: {
        setDriversLoading: (state, action: PayloadAction<boolean>) => {
            state.isLoading = action.payload;
        },
        setDriversError: (state, action: PayloadAction<string | null>) => {
            state.error = action.payload;
        },
        setActiveDrivers: (state, action: PayloadAction<Driver[]>) => {
            state.activeDrivers = action.payload;
        },
        updateActiveDriver: (state, action: PayloadAction<Driver>) => {
            const index = state.activeDrivers.findIndex(d => d.driverId === action.payload.driverId);
            if (index !== -1) {
                state.activeDrivers[index] = action.payload;
            } else {
                state.activeDrivers.push(action.payload);
            }
        },
    },
});

export const {
    setDriversLoading,
    setDriversError,
    setActiveDrivers,
    updateActiveDriver,
} = driversSlice.actions;

export default driversSlice.reducer;
