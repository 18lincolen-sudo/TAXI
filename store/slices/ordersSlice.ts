import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { Order } from '../../types';

interface OrdersState {
    activeOrders: Order[];
    historicalOrders: Order[];
    isLoading: boolean;
    error: string | null;
    lastFetchTimestamp: number;
}

const initialState: OrdersState = {
    activeOrders: [],
    historicalOrders: [],
    isLoading: false,
    error: null,
    lastFetchTimestamp: 0,
};

const ordersSlice = createSlice({
    name: 'orders',
    initialState,
    reducers: {
        setOrdersLoading: (state, action: PayloadAction<boolean>) => {
            state.isLoading = action.payload;
        },
        setOrdersError: (state, action: PayloadAction<string | null>) => {
            state.error = action.payload;
        },
        setActiveOrders: (state, action: PayloadAction<Order[]>) => {
            state.activeOrders = action.payload;
        },
        setHistoricalOrders: (state, action: PayloadAction<{ orders: Order[], timestamp: number }>) => {
            state.historicalOrders = action.payload.orders;
            state.lastFetchTimestamp = action.payload.timestamp;
        },
        updateActiveOrder: (state, action: PayloadAction<Order>) => {
            const index = state.activeOrders.findIndex(o => o.orderId === action.payload.orderId);
            if (index !== -1) {
                state.activeOrders[index] = action.payload;
            } else {
                state.activeOrders.unshift(action.payload);
            }
        },
    },
});

export const {
    setOrdersLoading,
    setOrdersError,
    setActiveOrders,
    setHistoricalOrders,
    updateActiveOrder,
} = ordersSlice.actions;

export default ordersSlice.reducer;
