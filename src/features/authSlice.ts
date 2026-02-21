import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import { api } from "../utils/api";

interface AuthState {
    user: any | null;
    token: string | null;
    loading: boolean;
    error: string | null;
    requiresRegistration: boolean;
    phone: string | null;
}

const initialState: AuthState = {
    user: null,
    token: null,
    loading: false,
    error: null,
    requiresRegistration: false,
    phone: null,
};

/* =======================
   1. REQUEST OTP
======================= */
export const requestOTP = createAsyncThunk(
    "auth/requestOTP",
    async (phone: string, { rejectWithValue }) => {
        try {
            const res = await api.post("/auth/request-otp", { phone });
            return res.data;
        } catch (error: any) {
            return rejectWithValue(
                error.response?.data?.message || "OTP request failed"
            );
        }
    }
);

/* =======================
   2. VERIFY OTP
======================= */
export const verifyOTP = createAsyncThunk(
    "auth/verifyOTP",
    async (
        data: { phone: string; otp: string },
        { rejectWithValue }
    ) => {
        try {
            const res = await api.post("/auth/verify-otp", data);
            return res.data;
        } catch (error: any) {
            return rejectWithValue(
                error.response?.data?.message || "OTP verification failed"
            );
        }
    }
);

/* =======================
   3. COMPLETE REGISTRATION
======================= */
export const completeRegistration = createAsyncThunk(
    "auth/completeRegistration",
    async (
        data: { phone: string; fullName: string },
        { rejectWithValue }
    ) => {
        try {
            const res = await api.post("/auth/complete-registration", data);
            return res.data;
        } catch (error: any) {
            return rejectWithValue(
                error.response?.data?.message || "Registration failed"
            );
        }
    }
);

const authSlice = createSlice({
    name: "auth",
    initialState,
    reducers: {
        logout: (state) => {
            state.user = null;
            state.token = null;
            state.phone = null;
            state.requiresRegistration = false;
        },
    },
    extraReducers: (builder) => {
        builder

            /* REQUEST OTP */
            .addCase(requestOTP.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(requestOTP.fulfilled, (state, action) => {
                state.loading = false;
                state.phone = action.payload.phone;
            })
            .addCase(requestOTP.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload as string;
            })

            /* VERIFY OTP */
            .addCase(verifyOTP.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(verifyOTP.fulfilled, (state, action) => {
                state.loading = false;

                if (action.payload.requiresRegistration) {
                    state.requiresRegistration = true;
                } else {
                    state.user = action.payload.user;
                    state.token = action.payload.token;
                    state.requiresRegistration = false;
                }
            })
            .addCase(verifyOTP.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload as string;
            })

            /* COMPLETE REGISTRATION */
            .addCase(completeRegistration.fulfilled, (state, action) => {
                state.user = action.payload.user;
                state.token = action.payload.token;
                state.requiresRegistration = false;
            });
    },
});

export const { logout } = authSlice.actions;
export default authSlice.reducer;