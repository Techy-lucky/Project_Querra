import { createContext, useContext, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

const AdminKeyContext = createContext(null);

export function AdminKeyProvider({ children }) {
  const [secretKey, setSecretKey] = useState("");
  const [verified, setVerified] = useState(false);
  const location = useLocation();

  useEffect(() => {
    if (location.pathname === "/") {
      setSecretKey("");
      setVerified(false);
    }
  }, [location.pathname]);

  function clearAdminKey() {
    setSecretKey("");
    setVerified(false);
  }

  return (
    <AdminKeyContext.Provider
      value={{ secretKey, setSecretKey, verified, setVerified, clearAdminKey }}
    >
      {children}
    </AdminKeyContext.Provider>
  );
}

export function useAdminKey() {
  const context = useContext(AdminKeyContext);
  if (!context) {
    throw new Error("useAdminKey must be used within an AdminKeyProvider.");
  }
  return context;
}
