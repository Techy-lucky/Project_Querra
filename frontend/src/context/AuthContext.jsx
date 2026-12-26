import { createContext, useContext, useEffect, useState } from "react";
import { apiRequest } from "../utils/apiClient";

const AuthContext = createContext();
const TOKEN_KEY = "querra-token";

function getSavedToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

function saveToken(newToken) {
  try {
    if (newToken) {
      window.localStorage.setItem(TOKEN_KEY, newToken);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors if blocked by browser
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(getSavedToken);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isCancelled = false;

    async function loadSession() {
      const savedToken = getSavedToken();
      if (!savedToken) {
        if (!isCancelled) {
          setUser(null);
          setToken(null);
          setLoading(false);
        }
        return;
      }

      try {
        const data = await apiRequest("/api/auth/me", {
          method: "GET",
          token: savedToken,
        });
        if (!isCancelled) {
          setToken(savedToken);
          setUser(data.user);
        }
      } catch {
        saveToken(null);
        if (!isCancelled) {
          setToken(null);
          setUser(null);
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    loadSession();

    return () => {
      isCancelled = true;
    };
  }, []);

  async function login(identifier, password) {
    const data = await apiRequest("/api/auth/login", {
      method: "POST",
      body: { identifier, password },
    });
    saveToken(data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }

  async function signup({ full_name, username, email, password }) {
    const data = await apiRequest("/api/auth/signup", {
      method: "POST",
      body: { full_name, username, email, password },
    });
    saveToken(data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }

  function logout() {
    saveToken(null);
    setToken(null);
    setUser(null);
  }

  const isAuthenticated = Boolean(user && token);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated,
        login,
        signup,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}