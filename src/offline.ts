import { useEffect, useState } from 'react'

type Status = 'Saving offline' | 'Offline ready' | 'Not cached'
async function verify() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext || !import.meta.env.PROD) return false
  const sw = navigator.serviceWorker
  if (!sw.controller) {
    const registration = await sw.register('/sw.js', { updateViaCache: 'none' })
    const installing = registration.installing
    if (installing) {
      await new Promise<void>((resolve, reject) => {
        const check = () => {
          if (installing.state === 'activated') resolve()
          if (installing.state === 'redundant') reject(Error('Installation failed'))
        }
        installing.addEventListener('statechange', check)
        check()
      })
    }
    await sw.ready
  } else if (navigator.onLine) {
    // Check for an update without delaying access to a working offline copy.
    void sw.register('/sw.js', { updateViaCache: 'none' }).catch(() => {})
  }
  return new Promise<boolean>((resolve, reject) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = (e) => {
      channel.port1.close()
      resolve(e.data === true)
    }
    if (sw.controller) sw.controller.postMessage('verify', [channel.port2])
    else reject(Error('Not controlled'))
  })
}
export function useOffline() {
  const [status, setStatus] = useState<Status>('Saving offline')
  const [checks, setChecks] = useState(0)
  const retry = () => setChecks((c) => c + 1)
  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      if (active) setStatus('Not cached')
    }, 60000)
    const complete = (ok: boolean) => {
      clearTimeout(timer)
      if (active) setStatus(ok ? 'Offline ready' : 'Not cached')
    }
    setStatus('Saving offline')
    verify()
      .then(complete)
      .catch(() => complete(false))
    window.addEventListener('online', retry)
    return () => {
      active = false
      clearTimeout(timer)
      window.removeEventListener('online', retry)
    }
  }, [checks])
  return { status, retry }
}
