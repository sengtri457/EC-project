"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  customerLogin,
  customerLogout,
  customerMe,
  customerRegister,
  customerUpdateProfile,
} from "@/lib/api";
import { removeStorageItem } from "@/lib/storage";
import type {
  CustomerProfilePayload,
  CustomerRegisterPayload,
  User,
} from "@/types";

// Pure optional form-fill presets for checkout testing; never used for auth.
export const SAMPLE_CHECKOUT_ADDRESSES: Array<{
  label: string;
  name: string;
  email: string;
  phone: string;
  telegram: string;
  cityProvince: string;
  khanDistrict: string;
  sangkatCommune: string;
  streetAddress: string;
  landmark: string;
}> = [
  {
    label: "Sophea (Phnom Penh - BKK1)",
    name: "Sophea Chan",
    email: "sophea.chan@gmail.com",
    phone: "012889977",
    telegram: "@sopheachan",
    cityProvince: "Phnom Penh",
    khanDistrict: "Boeng Keng Kang (BKK)",
    sangkatCommune: "Boeung Keng Kang 1",
    streetAddress: "House #42, Street 310",
    landmark: "Near Brown Coffee BKK57",
  },
  {
    label: "Vireak (Siem Reap - Wat Bo)",
    name: "Vireak Roth",
    email: "vireak.roth@outlook.com",
    phone: "098554433",
    telegram: "@vireak_sr",
    cityProvince: "Siem Reap",
    khanDistrict: "Krong Siem Reap",
    sangkatCommune: "Sala Kamreuk",
    streetAddress: "St. 07, Wat Bo Village",
    landmark: "Behind Wat Bo Temple",
  },
];

interface AuthContextType {
  user: User | null;
  isLoaded: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: CustomerRegisterPayload) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  updateProfile: (payload: CustomerProfilePayload) => Promise<User>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  const refreshUser = useCallback(async () => {
    try {
      const current = await customerMe();
      setUser(current);
      return current;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    // Drop legacy mock profile storage from before DB-backed accounts shipped.
    removeStorageItem("clothes_auth_user");
    let cancelled = false;
    customerMe()
      .then((current) => {
        if (!cancelled) {
          setUser(current);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const signedIn = await customerLogin(email, password);
    setUser(signedIn);
    return signedIn;
  }, []);

  const register = useCallback(async (payload: CustomerRegisterPayload) => {
    const created = await customerRegister(payload);
    setUser(created);
    return created;
  }, []);

  const logout = useCallback(async () => {
    try {
      await customerLogout();
    } finally {
      setUser(null);
    }
  }, []);

  const updateProfile = useCallback(
    async (payload: CustomerProfilePayload) => {
      const updated = await customerUpdateProfile(payload);
      setUser(updated);
      return updated;
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoaded,
        login,
        register,
        logout,
        refreshUser,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
