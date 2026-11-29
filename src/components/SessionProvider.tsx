"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { StudentProfile, UserAccount } from "@/types";

interface SessionContextValue {
  user: UserAccount | null;
  profile: StudentProfile | null;
  savedCount: number;
  applicationCount: number;
  loading: boolean;
  refreshSession: () => Promise<void>;
  activateDemoAccount: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue>({
  user: null,
  profile: null,
  savedCount: 0,
  applicationCount: 0,
  loading: false,
  refreshSession: async () => {},
  activateDemoAccount: async () => false,
  logout: async () => {},
});

export function SessionProvider({
  children,
  initialUser,
  initialProfile,
  initialSavedCount = 0,
  initialApplicationCount = 0,
}: {
  children: React.ReactNode;
  initialUser: UserAccount | null;
  initialProfile: StudentProfile | null;
  initialSavedCount?: number;
  initialApplicationCount?: number;
}) {
  const [user, setUser] = useState<UserAccount | null>(initialUser);
  const [profile, setProfile] = useState<StudentProfile | null>(initialProfile);
  const [savedCount, setSavedCount] = useState(initialSavedCount);
  const [applicationCount, setApplicationCount] = useState(
    initialApplicationCount
  );
  const [loading, setLoading] = useState(false);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    try {
      const authRes = await fetch("/api/auth", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (authRes.ok) {
        const authData = (await authRes.json()) as {
          user: UserAccount | null;
          profile: StudentProfile | null;
        };
        setUser(authData.user);
        setProfile(authData.profile);

        if (authData.user) {
          const [savedRes, appsRes] = await Promise.all([
            fetch("/api/saved", {
              cache: "no-store",
              credentials: "same-origin",
            }),
            fetch("/api/applications", {
              cache: "no-store",
              credentials: "same-origin",
            }),
          ]);
          if (savedRes.ok) {
            const savedData = (await savedRes.json()) as { items?: unknown[] };
            setSavedCount(savedData.items?.length ?? 0);
          }
          if (appsRes.ok) {
            const appsData = (await appsRes.json()) as {
              applications?: unknown[];
            };
            setApplicationCount(appsData.applications?.length ?? 0);
          }
        } else {
          setSavedCount(0);
          setApplicationCount(0);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUser(initialUser);
    setProfile(initialProfile);
    setSavedCount(initialSavedCount);
    setApplicationCount(initialApplicationCount);
  }, [initialUser, initialProfile, initialSavedCount, initialApplicationCount]);

  const activateDemoAccount = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action: "demo" }),
      });
      if (!res.ok) return false;
      await refreshSession();
      return true;
    } finally {
      setLoading(false);
    }
  }, [refreshSession]);

  const logout = useCallback(async () => {
    setLoading(true);
    try {
      await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action: "logout" }),
      });
      setUser(null);
      setProfile(null);
      setSavedCount(0);
      setApplicationCount(0);
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <SessionContext.Provider
      value={{
        user,
        profile,
        savedCount,
        applicationCount,
        loading,
        refreshSession,
        activateDemoAccount,
        logout,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  return useContext(SessionContext);
}
