'use client'

import { createContext, useContext } from 'react'

interface ThemeContextValue {
  isDark: boolean
}

const ThemeContext = createContext<ThemeContextValue>({ isDark: true })

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <ThemeContext.Provider value={{ isDark: true }}>
      {children}
    </ThemeContext.Provider>
  )
}

export const useTheme = () => useContext(ThemeContext)