import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics'
import { firebaseApp } from './firebaseApp'

/** Analytics is optional and only initialized in supported browser environments. */
const app = firebaseApp

export const firebaseAnalytics: Promise<Analytics | null> = app
  ? isSupported().then((supported) => supported ? getAnalytics(app) : null).catch(() => null)
  : Promise.resolve(null)
