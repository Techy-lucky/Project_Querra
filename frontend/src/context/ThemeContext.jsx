import { createContext, useContext, useEffect, useState } from "react";

const ThemeContext = createContext();

function getSavedTheme() {
  try {
    const saved = window.localStorage.getItem("querra-theme");
    if (saved === "dark") {
      return "dark";
    }
    return "light";
  } catch {
    return "light";
  }
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getSavedTheme);

  useEffect(() => {
    const htmlElement = document.documentElement;

    if (theme === "dark") {
      htmlElement.classList.add("dark-mode");
    } else {
      htmlElement.classList.remove("dark-mode");
    }

    try {
      window.localStorage.setItem("querra-theme", theme);
    } catch {
      // Ignore storage errors if browser blocks localStorage
    }
  }, [theme]);

  function toggleTheme() {
    if (theme === "dark") {
      setTheme("light");
    } else {
      setTheme("dark");
    }
  }

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}