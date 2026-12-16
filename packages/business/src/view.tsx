import { createContext, useContext, useState, useEffect, useCallback, type SetStateAction } from 'react'
export const Active = createContext(true)
export const useActive = () => useContext(Active)
export function useDelay(pending: boolean, delay = 150) {
  const [visible, set] = useState(false)
  useEffect(() => {
    if (!pending) {
      set(false)
      return
    }
    const timer = setTimeout(() => set(true), delay)
    return () => clearTimeout(timer)
  }, [pending, delay])
  return pending && visible
}

export const ViewState = createContext<Map<string, unknown> | null>(null)
export function useViewState<T>(key: string, initial: T) {
  const state = useContext(ViewState)
  const [value, update] = useState<T>(() => (state?.has(key) ? (state.get(key) as T) : initial))
  const set = useCallback(
    (action: SetStateAction<T>) =>
      update((old) => {
        const next = typeof action === 'function' ? (action as (prev: T) => T)(old) : action
        state?.set(key, next)
        return next
      }),
    [key, state],
  )
  return [value, set] as const
}
