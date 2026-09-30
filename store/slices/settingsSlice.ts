import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { SystemSettings } from '../../types';

interface SettingsState {
    data: SystemSettings;
    isLoading: boolean;
    error: string | null;
}

const initialState: SettingsState = {
    data: {},
    isLoading: false,
    error: null,
};

const settingsSlice = createSlice({
    name: 'settings',
    initialState,
    reducers: {
        setSettingsLoading: (state, action: PayloadAction<boolean>) => {
            state.isLoading = action.payload;
        },
        setSettingsError: (state, action: PayloadAction<string | null>) => {
            state.error = action.payload;
        },
        setSettingsData: (state, action: PayloadAction<SystemSettings>) => {
            state.data = action.payload;
        },
    },
});

export const { setSettingsLoading, setSettingsError, setSettingsData } = settingsSlice.actions;
export default settingsSlice.reducer;
